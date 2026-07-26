export {};

declare global {
  interface Window {
    voiceFlow?: {
      getState: () => Promise<string>;
      getSettings: () => Promise<Record<string, any>>;
      setSettings: (next: Record<string, unknown>) => Promise<Record<string, any>>;

      getHistory: () => Promise<Array<{ id: string; text: string; ts: number; durationMs: number; language?: string; recoverable?: boolean }>>;
      deleteHistory: (id: string) => Promise<void>;
      clearHistory: () => Promise<void>;
      retryHistory: (id: string) => Promise<{ ok: boolean; text?: string; error?: string }>;

      getDictionary: () => Promise<Array<{ id: string; word: string; starred: boolean; uses: number; createdAt: number }>>;
      addDictionary: (word: string, starred?: boolean) => Promise<any>;
      updateDictionary: (id: string, patch: Record<string, unknown>) => Promise<any>;
      deleteDictionary: (id: string) => Promise<void>;

      getReplacements: () => Promise<Array<{ id: string; from: string; to: string; caseSensitive: boolean }>>;
      saveReplacements: (items: unknown[]) => Promise<any>;

      getSnippets: () => Promise<Array<{ id: string; trigger: string; expansion: string; uses: number; createdAt: number }>>;
      saveSnippets: (items: unknown[]) => Promise<any>;

      getStyles: () => Promise<{ defaultTone: string; perCategory: Record<string, string> }>;
      saveStyles: (next: unknown) => Promise<any>;

      getStats: () => Promise<{ totalWords: number; totalSessions: number; lastDictationAt: number }>;

      getPermissions: () => Promise<Record<string, string>>;
      reloadPermissions: () => Promise<Record<string, string>>;
      requestMicrophone: () => Promise<boolean>;
      requestAccessibility: () => Promise<boolean>;
      testPaste: () => Promise<boolean>;
      openPrivacyPane: () => void;
      openMicrophonePane: () => void;
      openInputMonitoringPane: () => void;
      openAccessibilityPane: () => void;
      reloadHotkeyListener: () => Promise<{ listenerActive: boolean; startupOk: boolean; startupError: string | null; lastEventAt: number }>;
      relaunchApp: () => Promise<void>;
      showWelcome: () => void;

      startDictation: () => void;
      stopDictation: () => void;
      cancelDictation: () => void;
      cycleLanguage: () => Promise<string>;
      copyLastTranscript: () => Promise<string>;

      captureHotkey: () => Promise<string>;
      cancelHotkeyCapture: () => Promise<void>;
      hotkeyDiagnostics: () => Promise<{ listenerActive: boolean; startupOk: boolean; startupError: string | null; lastEventAt: number }>;
      whisperStatus: () => Promise<{ available: boolean; path: string; error?: string }>;
      whisperRecheck: () => Promise<{ available: boolean; path: string; error?: string }>;
      modelStatus: () => Promise<{ name: string; path: string; ready: boolean }>;
      redownloadModel: () => Promise<{ ok: boolean; path?: string; error?: string }>;
      onModelProgress: (cb: (info: { kind: string; downloadedBytes?: number; totalBytes?: number; error?: string }) => void) => void;
      onKeyEvent: (cb: (e: { name: string; state: string; ts: number }) => void) => void;
      onPermissionsChange: (cb: (snapshot: Record<string, string>) => void) => void;

      onState: (cb: (state: string) => void) => void;
      onAmplitude: (cb: (value: number) => void) => void;
      onLastTranscript: (cb: (text: string) => void) => void;
      onLanguageChange: (cb: (language: string) => void) => void;
      onNotice: (cb: (n: { kind: string; message: string }) => void) => void;
    };
    voiceFlowRecorder?: {
      onStart: (cb: (payload: { replyChannel?: string }) => void) => void;
      onPrewarm: (cb: () => void) => void;
      onStop: (cb: (payload: { replyChannel: string }) => void) => void;
      onCancel: (cb: () => void) => void;
      onRequestMic: (cb: (payload: { replyChannel: string }) => void) => void;
      onProbeMic: (cb: (payload: { replyChannel: string }) => void) => void;
      send: (channel: string, payload: Record<string, unknown>) => void;
      amplitude: (value: number) => void;
    };
  }
}
