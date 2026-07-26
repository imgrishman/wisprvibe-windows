import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { resolveWhisperCli } from './whisperCli';
import { transcribeViaServer } from './whisperServer';
import { log } from './logger';
import { whisperThreadCount } from './whisperPerf';

export class TranscriberError extends Error {
  constructor(public kind: 'timeout' | 'spawn' | 'runtime', message: string) {
    super(message);
  }
}

export interface TranscribeOptions {
  prompt?: string;
  timeoutMs?: number;
  /** Wall-clock recording length; passed to whisper `-d` so short clips decode faster. */
  durationMs?: number;
  /** Use persistent whisper-server when available. */
  preferServer?: boolean;
}

export function normalizeLanguageCode(input: string | undefined): string {
  const raw = (input ?? '').trim().toLowerCase();
  if (!raw) return 'auto';
  if (raw === 'auto') return 'auto';
  const head = raw.split(/[-_.]/)[0];
  if (/^[a-z]{2,3}$/.test(head)) return head;
  return 'auto';
}

export function computeTranscribeTimeoutMs(durationMs?: number): number {
  if (typeof durationMs === 'number' && durationMs > 0) {
    return Math.max(120_000, Math.min(1_800_000, durationMs * 4 + 60_000));
  }
  return 120_000;
}

export async function transcribeAudio(
  wavPath: string,
  modelPath: string,
  language: string,
  opts: TranscribeOptions = {}
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? computeTranscribeTimeoutMs(opts.durationMs);
  const withTimeout = { ...opts, timeoutMs };

  if (opts.preferServer) {
    try {
      return await transcribeViaServer(wavPath, modelPath, language, withTimeout);
    } catch (err) {
      log(`whisper_server_fallback:${String(err)}`);
    }
  }
  return transcribeFile(wavPath, modelPath, language, withTimeout);
}

export async function transcribeFile(
  wavPath: string,
  modelPath: string,
  language: string,
  opts: TranscribeOptions = {}
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? computeTranscribeTimeoutMs(opts.durationMs);
  const outputBase = wavPath.replace(/\.wav$/, '');
  const cliPath = await resolveWhisperCli();
  const langCode = normalizeLanguageCode(language);

  const threads = whisperThreadCount();
  const durationArg =
    typeof opts.durationMs === 'number' && opts.durationMs > 200
      ? Math.min(Math.ceil(opts.durationMs), 1_200_000)
      : 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };

    const args = [
      '-m', modelPath,
      '-f', wavPath,
      '-l', langCode,
      '-t', String(threads),
      '-np',
      '-bs', '1',
      '-bo', '1',
      '-nf',
      '--no-timestamps',
      '-otxt',
      '-of', outputBase
    ];
    if (durationArg > 0) {
      args.push('-d', String(durationArg));
    }
    if (opts.prompt && opts.prompt.trim().length > 0) {
      args.push('--prompt', opts.prompt.trim());
    }

    const child = spawn(cliPath, args, { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(() => reject(new TranscriberError('timeout', 'whisper-cli timed out')));
    }, timeoutMs);

    child.on('error', (error) => {
      clearTimeout(timer);
      finish(() => reject(new TranscriberError('spawn', error.message)));
    });

    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.on('close', async (code) => {
      clearTimeout(timer);
      if (settled) return;
      if (code !== 0) {
        const msg = stderr.includes('bad magic')
          ? 'Whisper model is corrupted. Click "Re-download model" in Settings.'
          : stderr.includes('failed to load model')
            ? 'Whisper model failed to load. The file may be incomplete — re-download it from Settings.'
            : (stderr.split('\n').filter((l) => l.trim()).slice(-3).join(' ') || `Exited with code ${code}`);
        finish(() => reject(new TranscriberError('runtime', msg)));
        return;
      }
      try {
        const text = (await readFile(`${outputBase}.txt`, 'utf8')).trim();
        await rm(`${outputBase}.txt`, { force: true });
        finish(() => resolve(text));
      } catch (error) {
        const tail = stderr.split('\n').filter((l) => l.trim()).slice(-3).join(' ');
        finish(() => reject(new TranscriberError('runtime', tail || `Failed to read transcript: ${String(error)}`)));
      }
    });
  });
}
