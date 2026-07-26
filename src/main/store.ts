import Store from 'electron-store';
import type {
  CleanupLevel,
  DictionaryEntry,
  ReplacementEntry,
  SnippetEntry,
  StylesConfig,
  TranscriptRecord
} from '../shared/types';

export interface VoiceFlowSettings {
  hotkey: string;
  pasteEnabled: boolean;
  preserveClipboard: boolean;
  language: string;
  languages: string[];
  modelName: string;
  retentionCount: number;
  saveHistory: boolean;
  launchAtLogin: boolean;
  pushToTalk: boolean;
  smartFormatting: boolean;
  pressEnterCommand: boolean;
  cleanupLevel: CleanupLevel;
  flowBarVisible: boolean;
  audioRetentionDays: number;
  privacyMode: boolean;
  /** Keep whisper-server loaded (~2GB RAM) for faster dictation. */
  keepModelLoaded: boolean;
  /** In Cursor, auto @-mention spoken file names. */
  cursorFileTagging: boolean;
}

type StoreSchema = {
  settings: VoiceFlowSettings;
  history: TranscriptRecord[];
  dictionary: DictionaryEntry[];
  replacements: ReplacementEntry[];
  snippets: SnippetEntry[];
  styles: StylesConfig;
  stats: { totalWords: number; totalSessions: number; lastDictationAt: number };
  meta: { welcomeShownAt: number; appVersion: string };
};

const defaults: StoreSchema = {
  settings: {
    hotkey: 'RIGHT ALT',
    pasteEnabled: true,
    preserveClipboard: true,
    language: 'en',
    languages: ['en'],
    modelName: 'ggml-large-v3-turbo.bin',
    retentionCount: 200,
    saveHistory: true,
    launchAtLogin: false,
    pushToTalk: true,
    smartFormatting: true,
    pressEnterCommand: true,
    cleanupLevel: 'light',
    flowBarVisible: true,
    audioRetentionDays: 14,
    privacyMode: false,
    keepModelLoaded: true,
    cursorFileTagging: true
  },
  history: [],
  dictionary: [],
  replacements: [],
  snippets: [],
  styles: { defaultTone: 'neutral', perCategory: {} },
  stats: { totalWords: 0, totalSessions: 0, lastDictationAt: 0 },
  meta: { welcomeShownAt: 0, appVersion: '' }
};

const rawStore: any = new (Store as any)({ defaults });

/** Coerce locale codes like "en-US" / "en_GB" to whisper.cpp's 2-letter ISO. */
function normalizeLang(code: string | undefined): string {
  const raw = (code ?? '').trim().toLowerCase();
  if (!raw) return 'en';
  if (raw === 'auto') return 'auto';
  const head = raw.split(/[-_.]/)[0];
  return /^[a-z]{2,3}$/.test(head) ? head : 'en';
}

function migrateSettings(s: VoiceFlowSettings): VoiceFlowSettings {
  const merged = { ...defaults.settings, ...s };
  const language = normalizeLang(merged.language);
  const languages = (merged.languages?.length ? merged.languages : [language])
    .map(normalizeLang)
    .filter((v, i, a) => a.indexOf(v) === i);
  return { ...merged, language, languages };
}

export function getSettings(): VoiceFlowSettings {
  const stored = rawStore.get('settings') as VoiceFlowSettings;
  const migrated = migrateSettings(stored);
  if (
    migrated.language !== stored?.language ||
    JSON.stringify(migrated.languages) !== JSON.stringify(stored?.languages)
  ) {
    rawStore.set('settings', migrated);
  }
  return migrated;
}

export function setSettings(next: VoiceFlowSettings): void {
  rawStore.set('settings', migrateSettings(next));
}

export function getHistory(): TranscriptRecord[] {
  return rawStore.get('history') as TranscriptRecord[];
}

export function setHistory(next: TranscriptRecord[]): void {
  rawStore.set('history', next);
}

export function appendHistory(record: TranscriptRecord): void {
  if (!getSettings().saveHistory || getSettings().privacyMode) return;
  const retention = getSettings().retentionCount;
  const next = [record, ...getHistory()].slice(0, retention);
  setHistory(next);
}

export function getDictionary(): DictionaryEntry[] {
  return (rawStore.get('dictionary') as DictionaryEntry[]) ?? [];
}

export function setDictionary(next: DictionaryEntry[]): void {
  rawStore.set('dictionary', next);
}

export function getReplacements(): ReplacementEntry[] {
  return (rawStore.get('replacements') as ReplacementEntry[]) ?? [];
}

export function setReplacements(next: ReplacementEntry[]): void {
  rawStore.set('replacements', next);
}

export function getSnippets(): SnippetEntry[] {
  return (rawStore.get('snippets') as SnippetEntry[]) ?? [];
}

export function setSnippets(next: SnippetEntry[]): void {
  rawStore.set('snippets', next);
}

export function getStyles(): StylesConfig {
  return (rawStore.get('styles') as StylesConfig) ?? defaults.styles;
}

export function setStyles(next: StylesConfig): void {
  rawStore.set('styles', next);
}

export function getStats() {
  return rawStore.get('stats') ?? defaults.stats;
}

export function setStats(next: typeof defaults.stats): void {
  rawStore.set('stats', next);
}

export function bumpStats(words: number): void {
  const cur = getStats();
  setStats({
    totalWords: cur.totalWords + words,
    totalSessions: cur.totalSessions + 1,
    lastDictationAt: Date.now()
  });
}

export function getMeta() {
  return { ...defaults.meta, ...((rawStore.get('meta') as Partial<typeof defaults.meta>) ?? {}) };
}

export function setMeta(next: Partial<typeof defaults.meta>): void {
  rawStore.set('meta', { ...getMeta(), ...next });
}

