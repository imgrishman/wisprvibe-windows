import { spawn, type ChildProcess } from 'node:child_process';
import { createConnection } from 'node:net';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';
import { log } from './logger';
import { normalizeLanguageCode, type TranscribeOptions } from './transcriber';
import { bundledWhisperServerPath, whisperBackendsPath } from './whisperBinaries';
import { whisperThreadCount } from './whisperPerf';

let serverProcess: ChildProcess | null = null;
let serverPort = 0;
let loadedModelPath = '';
let starting: Promise<boolean> | null = null;
let restartAttempts = 0;

function bundledServerPath(): string | null {
  return bundledWhisperServerPath();
}

async function pickPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      const port = addr.port;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(port: number, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const open = await new Promise<boolean>((resolve) => {
      const socket = createConnection({ host: '127.0.0.1', port }, () => {
        socket.end();
        resolve(true);
      });
      socket.on('error', () => resolve(false));
    });
    if (open) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('whisper-server did not become ready in time');
}

export function isWhisperServerRunning(): boolean {
  return Boolean(serverProcess && !serverProcess.killed && serverPort > 0);
}

export async function stopWhisperServer(): Promise<void> {
  if (!serverProcess) return;
  try {
    serverProcess.kill('SIGTERM');
  } catch {
    // ignore
  }
  serverProcess = null;
  serverPort = 0;
  loadedModelPath = '';
  starting = null;
}

export async function ensureWhisperServer(modelPath: string): Promise<boolean> {
  if (isWhisperServerRunning() && loadedModelPath === modelPath) return true;
  if (starting) return starting;

  starting = (async () => {
    await stopWhisperServer();
    const bin = bundledServerPath();
    if (!bin) {
      log('whisper_server_missing:bundled binary not found');
      return false;
    }

    const port = await pickPort();
    const threads = whisperThreadCount();
    const backends = whisperBackendsPath();
    const env = { ...process.env };
    if (existsSync(backends) && readdirSync(backends).some((f) => f.endsWith('.dll') || f.endsWith('.so'))) {
      env.GGML_BACKEND_PATH = backends;
    }

    const child = spawn(
      bin,
      [
        '-m', modelPath,
        '--host', '127.0.0.1',
        '--port', String(port),
        '-t', String(threads),
        '-nf',
        '-bs', '1',
        '-bo', '1',
        '-nt'
      ],
      { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    );

    serverProcess = child;
    serverPort = port;
    loadedModelPath = modelPath;

    child.stderr?.on('data', (d) => {
      const msg = d.toString().trim();
      if (msg) log(`whisper_server:${msg.slice(0, 300)}`);
    });

    child.on('exit', (code) => {
      log(`whisper_server_exit:${code ?? 'null'}`);
      if (serverProcess === child) {
        serverProcess = null;
        serverPort = 0;
        loadedModelPath = '';
      }
      if (restartAttempts < 3) {
        restartAttempts += 1;
        setTimeout(() => {
          void ensureWhisperServer(modelPath).catch(() => undefined);
        }, 1500 * restartAttempts);
      }
    });

    try {
      await waitForServer(port);
      restartAttempts = 0;
      log(`whisper_server_ready:127.0.0.1:${port}`);
      return true;
    } catch (err) {
      log(`whisper_server_boot_failed:${String(err)}`);
      await stopWhisperServer();
      return false;
    } finally {
      starting = null;
    }
  })();

  return starting;
}

function parseInferenceJson(body: string): string {
  try {
    const data = JSON.parse(body) as { text?: string; result?: { text?: string } };
    if (typeof data.text === 'string') return data.text.trim();
    if (typeof data.result?.text === 'string') return data.result.text.trim();
  } catch {
    // fall through
  }
  return body.trim();
}

export async function transcribeViaServer(
  wavPath: string,
  modelPath: string,
  language: string,
  opts: TranscribeOptions = {}
): Promise<string> {
  const ready = await ensureWhisperServer(modelPath);
  if (!ready || !serverPort) {
    throw new Error('whisper-server unavailable');
  }

  const lang = normalizeLanguageCode(language);
  const wavBytes = await readFile(wavPath);
  const form = new FormData();
  form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), basename(wavPath));
  form.append('response_format', 'json');
  form.append('temperature', '0.0');
  form.append('language', lang);
  if (opts.prompt?.trim()) {
    form.append('prompt', opts.prompt.trim());
  }
  if (typeof opts.durationMs === 'number' && opts.durationMs > 200) {
    form.append('duration', String(Math.min(Math.ceil(opts.durationMs), 1_200_000)));
  }

  const timeoutMs =
    opts.timeoutMs ??
  Math.max(120_000, Math.min(1_800_000, (opts.durationMs ?? 60_000) * 4 + 60_000));

  const res = await fetch(`http://127.0.0.1:${serverPort}/inference`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(timeoutMs)
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(text.slice(0, 400) || `whisper-server HTTP ${res.status}`);
  }
  return parseInferenceJson(text);
}
