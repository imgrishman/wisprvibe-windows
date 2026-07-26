import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { app } from 'electron';
import { bundledWhisperCliPath } from './whisperBinaries';

const execFileAsync = promisify(execFile);

const FALLBACK_SEARCH_PATHS = [
  'C:\\Program Files\\whisper-cpp\\whisper-cli.exe',
  'C:\\tools\\whisper-cpp\\whisper-cli.exe'
];

let cachedPath: string | null = null;

async function tryUserPath(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', '(Get-Command whisper-cli.exe -ErrorAction SilentlyContinue).Source'],
      { timeout: 4000, windowsHide: true }
    );
    const p = stdout.trim();
    if (p && existsSync(p)) return p;
  } catch {
    // ignore
  }
  return null;
}

export async function resolveWhisperCli(): Promise<string> {
  if (cachedPath) return cachedPath;

  const bundled = bundledWhisperCliPath();
  if (bundled) {
    cachedPath = bundled;
    return bundled;
  }

  if (app.isPackaged) {
    return 'whisper-cli.exe';
  }

  for (const p of FALLBACK_SEARCH_PATHS) {
    if (existsSync(p)) {
      cachedPath = p;
      return p;
    }
  }

  const fromPath = await tryUserPath();
  if (fromPath) {
    cachedPath = fromPath;
    return fromPath;
  }

  return 'whisper-cli.exe';
}

export async function ensureWhisperCli(): Promise<{ available: boolean; path: string; error?: string }> {
  const path = await resolveWhisperCli();
  return new Promise((resolve) => {
    const child = spawn(path, ['--help'], { windowsHide: true });
    let resolved = false;
    const finish = (result: { available: boolean; path: string; error?: string }) => {
      if (resolved) return;
      resolved = true;
      resolve(result);
    };
    child.on('error', (err) => finish({ available: false, path, error: err.message }));
    child.on('close', (code) => finish({ available: code === 0, path, error: code === 0 ? undefined : `exit ${code}` }));
    setTimeout(() => {
      if (!resolved) {
        try {
          child.kill();
        } catch {
          // ignore
        }
        finish({ available: false, path, error: 'timeout' });
      }
    }, 5000);
  });
}
