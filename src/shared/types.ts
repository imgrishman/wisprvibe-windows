export type AppState =
  | 'Idle'
  | 'Recording'
  | 'FinalizingAudio'
  | 'Transcribing'
  | 'Delivering'
  | 'Done'
  | 'Failed';

export type PermissionState = 'unknown' | 'granted' | 'denied' | 'restricted';

export interface PermissionSnapshot {
  microphone: PermissionState;
  inputMonitoring: PermissionState;
  accessibility: PermissionState;
}

export interface TranscriptRecord {
  id: string;
  text: string;
  ts: number;
  durationMs: number;
  language?: string;
  rawText?: string;
  recoverable?: boolean;
  audioPath?: string;
}

export interface DictionaryEntry {
  id: string;
  word: string;
  starred: boolean;
  uses: number;
  createdAt: number;
}

export interface ReplacementEntry {
  id: string;
  from: string;
  to: string;
  caseSensitive: boolean;
}

export interface SnippetEntry {
  id: string;
  trigger: string;
  expansion: string;
  uses: number;
  createdAt: number;
}

export type CleanupLevel = 'none' | 'light' | 'medium' | 'high';

export type StyleTone = 'neutral' | 'professional' | 'casual' | 'genz' | 'partner';

export interface StylesConfig {
  defaultTone: StyleTone;
  perCategory: Record<string, StyleTone>;
}

export type HubSection =
  | 'home'
  | 'history'
  | 'dictionary'
  | 'snippets'
  | 'styles'
  | 'insights'
  | 'settings';
