import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { assetPath } from './paths';

export function bundledWhisperCliPath(): string | null {
  try {
    const p = assetPath(join('whisper', 'whisper-cli.exe'));
    return existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

export function bundledWhisperServerPath(): string | null {
  try {
    const p = assetPath(join('whisper', 'whisper-server.exe'));
    return existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

export function whisperBackendsPath(): string {
  return assetPath('whisper/backends');
}
