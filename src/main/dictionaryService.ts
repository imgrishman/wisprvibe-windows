import { randomUUID } from 'node:crypto';
import type { DictionaryEntry } from '../shared/types';
import { getDictionary, setDictionary } from './store';

export function listDictionary(): DictionaryEntry[] {
  return getDictionary();
}

export function addDictionaryEntry(word: string, starred = false): DictionaryEntry {
  const trimmed = word.trim();
  if (!trimmed) throw new Error('Empty word');
  const existing = getDictionary().find((e) => e.word.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;
  const entry: DictionaryEntry = {
    id: randomUUID(),
    word: trimmed,
    starred,
    uses: 0,
    createdAt: Date.now()
  };
  setDictionary([entry, ...getDictionary()]);
  return entry;
}

export function updateDictionaryEntry(id: string, patch: Partial<DictionaryEntry>): DictionaryEntry | null {
  const list = getDictionary();
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  const updated = { ...list[idx], ...patch };
  list[idx] = updated;
  setDictionary(list);
  return updated;
}

export function deleteDictionaryEntry(id: string): void {
  setDictionary(getDictionary().filter((e) => e.id !== id));
}

export function bumpUsage(words: string[]): void {
  if (words.length === 0) return;
  const set = new Set(words.map((w) => w.toLowerCase()));
  const list = getDictionary().map((e) => {
    if (set.has(e.word.toLowerCase())) return { ...e, uses: e.uses + 1 };
    return e;
  });
  setDictionary(list);
}

export function starredWords(): string[] {
  return getDictionary().filter((e) => e.starred).map((e) => e.word);
}
