import { app } from 'electron';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface RecoveryRecord {
  id: string;
  audioPath: string;
  startedAt: number;
  language: string;
}

const RECOVERY_FILE = () => join(app.getPath('userData'), 'recovery.json');
const AUDIO_DIR = () => join(app.getPath('userData'), 'audio');

export function ensureAudioDir(): string {
  const dir = AUDIO_DIR();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function readRecoveryQueue(): RecoveryRecord[] {
  const file = RECOVERY_FILE();
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as RecoveryRecord[];
  } catch {
    return [];
  }
}

export function writeRecoveryQueue(items: RecoveryRecord[]): void {
  writeFileSync(RECOVERY_FILE(), JSON.stringify(items, null, 2));
}

export function pushRecovery(rec: RecoveryRecord): void {
  const items = readRecoveryQueue();
  items.push(rec);
  writeRecoveryQueue(items);
}

export function popRecovery(id: string): RecoveryRecord | null {
  const items = readRecoveryQueue();
  const idx = items.findIndex((x) => x.id === id);
  if (idx === -1) return null;
  const [removed] = items.splice(idx, 1);
  writeRecoveryQueue(items);
  return removed ?? null;
}

export function removeRecovery(id: string): void {
  popRecovery(id);
}

export function pruneOldAudio(retentionDays: number): void {
  const dir = AUDIO_DIR();
  if (!existsSync(dir)) return;
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const recoveryIds = new Set(readRecoveryQueue().map((r) => r.id));
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    const stat = statSync(file);
    const id = name.replace(/\.wav$/, '');
    if (stat.mtimeMs < cutoff && !recoveryIds.has(id)) {
      rmSync(file, { force: true });
    }
  }
}

export type { RecoveryRecord };
