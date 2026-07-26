import { randomUUID } from 'node:crypto';
import type { TranscriptRecord } from '../shared/types';
import { appendHistory, getHistory, setHistory } from './store';

export function addHistory(text: string, durationMs: number, language?: string, audioPath?: string): TranscriptRecord {
  const record: TranscriptRecord = {
    id: randomUUID(),
    text,
    ts: Date.now(),
    durationMs,
    language,
    audioPath,
    recoverable: Boolean(audioPath)
  };
  if (text.trim().length > 0) {
    appendHistory(record);
  }
  return record;
}

export function addUnrecoveredAudio(audioPath: string, durationMs: number, language?: string): TranscriptRecord {
  const record: TranscriptRecord = {
    id: randomUUID(),
    text: '',
    ts: Date.now(),
    durationMs,
    language,
    audioPath,
    recoverable: true
  };
  appendHistory(record);
  return record;
}

export function findRecord(id: string): TranscriptRecord | null {
  return getHistory().find((r) => r.id === id) ?? null;
}

export function updateRecord(id: string, patch: Partial<TranscriptRecord>): void {
  const list = getHistory();
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return;
  list[idx] = { ...list[idx], ...patch };
  setHistory(list);
}
