import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('voiceFlow', {
  getState: () => ipcRenderer.invoke('voiceflow:get-state'),
  getSettings: () => ipcRenderer.invoke('voiceflow:get-settings'),
  setSettings: (next: Record<string, unknown>) => ipcRenderer.invoke('voiceflow:set-settings', next),

  getHistory: () => ipcRenderer.invoke('voiceflow:get-history'),
  deleteHistory: (id: string) => ipcRenderer.invoke('voiceflow:history:delete', id),
  clearHistory: () => ipcRenderer.invoke('voiceflow:history:clear'),
  retryHistory: (id: string) => ipcRenderer.invoke('voiceflow:history:retry', id),

  getDictionary: () => ipcRenderer.invoke('voiceflow:dictionary:get'),
  addDictionary: (word: string, starred?: boolean) =>
    ipcRenderer.invoke('voiceflow:dictionary:add', { word, starred }),
  updateDictionary: (id: string, patch: Record<string, unknown>) =>
    ipcRenderer.invoke('voiceflow:dictionary:update', { id, patch }),
  deleteDictionary: (id: string) => ipcRenderer.invoke('voiceflow:dictionary:delete', id),

  getReplacements: () => ipcRenderer.invoke('voiceflow:replacements:get'),
  saveReplacements: (items: unknown[]) => ipcRenderer.invoke('voiceflow:replacements:save', items),

  getSnippets: () => ipcRenderer.invoke('voiceflow:snippets:get'),
  saveSnippets: (items: unknown[]) => ipcRenderer.invoke('voiceflow:snippets:save', items),

  getStyles: () => ipcRenderer.invoke('voiceflow:styles:get'),
  saveStyles: (next: unknown) => ipcRenderer.invoke('voiceflow:styles:save', next),

  getStats: () => ipcRenderer.invoke('voiceflow:stats:get'),

  getPermissions: () => ipcRenderer.invoke('voiceflow:get-permissions'),
  reloadPermissions: () => ipcRenderer.invoke('voiceflow:reload-permissions'),
  requestMicrophone: () => ipcRenderer.invoke('voiceflow:request-mic'),
  requestAccessibility: () => ipcRenderer.invoke('voiceflow:request-accessibility'),
  testPaste: () => ipcRenderer.invoke('voiceflow:test-paste'),
  openPrivacyPane: () => ipcRenderer.send('voiceflow:open-privacy-pane'),
  openMicrophonePane: () => ipcRenderer.send('voiceflow:open-microphone-pane'),
  openInputMonitoringPane: () => ipcRenderer.send('voiceflow:open-input-monitoring-pane'),
  openAccessibilityPane: () => ipcRenderer.send('voiceflow:open-accessibility-pane'),
  reloadHotkeyListener: () => ipcRenderer.invoke('voiceflow:hotkey:reload'),
  relaunchApp: () => ipcRenderer.invoke('voiceflow:app:relaunch'),
  showWelcome: () => ipcRenderer.send('voiceflow:welcome:show'),

  startDictation: () => ipcRenderer.send('voiceflow:dictation:start'),
  stopDictation: () => ipcRenderer.send('voiceflow:dictation:stop'),
  cancelDictation: () => ipcRenderer.send('voiceflow:dictation:cancel'),
  cycleLanguage: () => ipcRenderer.invoke('voiceflow:language:cycle'),
  copyLastTranscript: () => ipcRenderer.invoke('voiceflow:transcript:copy-last'),

  captureHotkey: () => ipcRenderer.invoke('voiceflow:hotkey:capture'),
  cancelHotkeyCapture: () => ipcRenderer.invoke('voiceflow:hotkey:cancel-capture'),
  hotkeyDiagnostics: () => ipcRenderer.invoke('voiceflow:hotkey:diagnostics'),
  whisperStatus: () => ipcRenderer.invoke('voiceflow:whisper:status'),
  whisperRecheck: () => ipcRenderer.invoke('voiceflow:whisper:recheck'),
  modelStatus: () => ipcRenderer.invoke('voiceflow:model:status'),
  redownloadModel: () => ipcRenderer.invoke('voiceflow:model:redownload'),
  onModelProgress: (cb: (info: { kind: string; downloadedBytes?: number; totalBytes?: number; error?: string }) => void) => {
    ipcRenderer.on('voiceflow:model-progress', (_event, payload) => cb(payload));
  },
  onKeyEvent: (cb: (e: { name: string; state: string; ts: number }) => void) => {
    ipcRenderer.on('voiceflow:key-event', (_event, payload) => cb(payload));
  },
  onPermissionsChange: (cb: (snapshot: unknown) => void) => {
    ipcRenderer.on('voiceflow:permissions', (_event, payload) => cb(payload));
  },

  onState: (cb: (state: string) => void) => {
    ipcRenderer.on('voiceflow:state', (_event, state) => cb(state));
  },
  onAmplitude: (cb: (value: number) => void) => {
    ipcRenderer.on('voiceflow:amplitude', (_event, value) => cb(value));
  },
  onLastTranscript: (cb: (text: string) => void) => {
    ipcRenderer.on('voiceflow:last-transcript', (_event, text) => cb(text));
  },
  onLanguageChange: (cb: (language: string) => void) => {
    ipcRenderer.on('voiceflow:language', (_event, language) => cb(language));
  },
  onNotice: (cb: (n: { kind: string; message: string }) => void) => {
    ipcRenderer.on('voiceflow:notice', (_event, payload) => cb(payload));
  }
});

contextBridge.exposeInMainWorld('voiceFlowRecorder', {
  onStart: (cb: (payload: { replyChannel?: string }) => void) => {
    ipcRenderer.on('voiceflow:recorder:start', (_event, payload) => cb(payload ?? {}));
  },
  onPrewarm: (cb: () => void) => {
    ipcRenderer.on('voiceflow:recorder:prewarm', () => cb());
  },
  onStop: (cb: (payload: { replyChannel: string }) => void) => {
    ipcRenderer.on('voiceflow:recorder:stop', (_event, payload) => cb(payload));
  },
  onCancel: (cb: () => void) => {
    ipcRenderer.on('voiceflow:recorder:cancel', () => cb());
  },
  onRequestMic: (cb: (payload: { replyChannel: string }) => void) => {
    ipcRenderer.on('voiceflow:recorder:request-mic', (_event, payload) => cb(payload));
  },
  onProbeMic: (cb: (payload: { replyChannel: string }) => void) => {
    ipcRenderer.on('voiceflow:recorder:probe-mic', (_event, payload) => cb(payload));
  },
  send: (channel: string, payload: Record<string, unknown>) => {
    const allowed =
      channel.startsWith('voiceflow:recorder:started:') ||
      channel.startsWith('voiceflow:recorder:stopped:') ||
      channel.startsWith('voiceflow:recorder:mic:') ||
      channel.startsWith('voiceflow:recorder:probe:');
    if (!allowed) return;
    ipcRenderer.send(channel, payload);
  },
  amplitude: (value: number) => {
    ipcRenderer.send('voiceflow:recorder:amplitude', { value });
  }
});
