import { app, BrowserWindow, clipboard, ipcMain, nativeImage, powerMonitor, shell } from 'electron';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { installCrashGuard } from './crashGuard';
import { deliverText } from './delivery';
import {
  addDictionaryEntry,
  bumpUsage,
  deleteDictionaryEntry,
  listDictionary,
  starredWords,
  updateDictionaryEntry
} from './dictionaryService';
import { addHistory, addUnrecoveredAudio, findRecord, updateRecord } from './historyService';
import { HotkeyService } from './hotkey';
import { log } from './logger';
import { ensureModel, getModelPath, isModelReady, onModelProgress, warmupWhisperCli } from './modelManager';
import { assertPathInsideDir } from './pathSafety';
import { assetPath } from './paths';
import {
  derivePermissionMode,
  getPermissionSnapshot,
  openAccessibilityPane,
  openInputMonitoringPane,
  openMicrophonePane,
  openSystemPrivacyPane,
  requestAccessibilityPrompt,
  requestMicrophone
} from './permissions';
import { buildWhisperPrompt, postprocess } from './postprocess';
import { RecorderBridge } from './recorderBridge';
import {
  popRecovery,
  pruneOldAudio,
  pushRecovery,
  readRecoveryQueue,
  ensureAudioDir
} from './recovery';
import { mergeValidatedSettings, validateHubSection } from './settingsValidation';
import { AppStateMachine } from './stateMachine';
import {
  bumpStats,
  getMeta,
  getReplacements,
  getSettings,
  getSnippets,
  getStats,
  getStyles,
  setHistory,
  getHistory,
  setMeta,
  setReplacements,
  setSettings,
  setSnippets,
  setStyles
} from './store';
import { TranscriptionQueue } from './transcriptionQueue';
import { createTray } from './tray';
import { prewarmAutomationWorker, stopAutomationWorker } from './winAutomation';
import { ensureWhisperServer, stopWhisperServer } from './whisperServer';
import { createFlowBarWindow, createHubWindow, createRecorderWindow, createWelcomeWindow, setFlowBarInteractive } from './windows';

const state = new AppStateMachine();
const hotkeys = new HotkeyService();
const queue = new TranscriptionQueue();

installCrashGuard();

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}
let flowBarWindow: BrowserWindow | null = null;
let hubWindow: BrowserWindow | null = null;
let recorderWindow: BrowserWindow | null = null;
let welcomeWindow: BrowserWindow | null = null;
let recorderBridge: RecorderBridge | null = null;
let trayRef: ReturnType<typeof createTray> | null = null;
let currentModelPath = '';
let maxRecordingTimer: NodeJS.Timeout | null = null;
let warningTimer: NodeJS.Timeout | null = null;
let toggleRecordingArmed = false;
let lastTranscript = '';
let cancelRequested = false;
let ipcRegistered = false;
let pipelineActive = false;
let whisperCliStatus: { available: boolean; path: string; error?: string } = { available: false, path: '' };
let cachedPermissionMode: ReturnType<typeof derivePermissionMode> = 'full';

const MAX_DICTATION_MS = 20 * 60 * 1000;
const WARNING_AT_MS = 19 * 60 * 1000;

function showHubAt(section: string): void {
  if (!hubWindow) return;
  const safe = validateHubSection(section);
  const reveal = (): void => {
    hubWindow?.show();
    hubWindow?.focus();
    hubWindow?.webContents.executeJavaScript(`window.location.hash = ${JSON.stringify(safe)}`).catch(() => undefined);
  };
  if (hubWindow.webContents.isLoading()) {
    hubWindow.once('ready-to-show', reveal);
  } else {
    reveal();
  }
}

app.on('second-instance', () => {
  showHubAt('home');
});

function recreateRecorderWindow(): void {
  if (recorderWindow && !recorderWindow.isDestroyed()) {
    recorderWindow.removeAllListeners('closed');
    recorderWindow.destroy();
  }
  recorderWindow = createRecorderWindow();
  recorderWindow.webContents.on('render-process-gone', () => {
    log('recorder_render_process_gone');
    recreateRecorderWindow();
  });
  if (recorderBridge) {
    recorderBridge.updateWindow(recorderWindow);
  } else {
    recorderBridge = new RecorderBridge(recorderWindow);
  }
  void recorderBridge?.prewarmMicrophone();
}

function showWelcome(): void {
  if (!welcomeWindow || welcomeWindow.isDestroyed()) {
    welcomeWindow = createWelcomeWindow();
    welcomeWindow.on('closed', () => {
      welcomeWindow = null;
    });
    welcomeWindow.once('ready-to-show', () => {
      welcomeWindow?.show();
      welcomeWindow?.focus();
    });
  } else {
    welcomeWindow.show();
    welcomeWindow.focus();
  }
}

function setState(next: Parameters<AppStateMachine['force']>[0]): void {
  state.force(next, flowBarWindow);
  if (!flowBarWindow || flowBarWindow.isDestroyed()) return;
  if (!getSettings().flowBarVisible) {
    flowBarWindow.hide();
    return;
  }
  if (next === 'Idle') {
    setTimeout(() => {
      if (state.current === 'Idle') flowBarWindow?.hide();
    }, 1500);
  } else {
    flowBarWindow.showInactive();
  }
}

function notify(kind: string, message: string): void {
  if (!flowBarWindow || flowBarWindow.isDestroyed()) return;
  flowBarWindow.webContents.send('voiceflow:notice', { kind, message });
}

function broadcastLanguage(): void {
  const lang = getSettings().language;
  if (flowBarWindow && !flowBarWindow.isDestroyed()) {
    flowBarWindow.webContents.send('voiceflow:language', lang);
  }
}

function clearTimers(): void {
  if (maxRecordingTimer) {
    clearTimeout(maxRecordingTimer);
    maxRecordingTimer = null;
  }
  if (warningTimer) {
    clearTimeout(warningTimer);
    warningTimer = null;
  }
}

async function runPipeline(): Promise<void> {
  if (!recorderBridge || pipelineActive) return;
  pipelineActive = true;
  setState('FinalizingAudio');
  clearTimers();

  const settings = getSettings();
  const persistAudio = !settings.privacyMode && settings.audioRetentionDays > 0;

  let rec;
  try {
    rec = await recorderBridge.stop(persistAudio);
  } catch (error) {
    log(`pipeline_recorder_error:${String(error)}`);
    notify('error', String(error));
    setState('Failed');
    setTimeout(() => setState('Idle'), 1200);
    pipelineActive = false;
    return;
  }

  if (cancelRequested) {
    cancelRequested = false;
    setState('Idle');
    pipelineActive = false;
    return;
  }

  if (!rec.wavPath) {
    setState('Idle');
    pipelineActive = false;
    return;
  }

  setState('Transcribing');

  if (persistAudio) {
    pushRecovery({
      id: rec.id,
      audioPath: rec.wavPath,
      startedAt: Date.now(),
      language: settings.language
    });
  }

  const prompt = buildWhisperPrompt(starredWords());

  let rawText = '';
  try {
    rawText = await queue.enqueue(
      rec.wavPath,
      currentModelPath,
      settings.language,
      {
        prompt,
        durationMs: rec.durationMs,
        preferServer: settings.keepModelLoaded
      },
      persistAudio
    );
  } catch (err) {
    log(`pipeline_transcribe_error:${String(err)}`);
    if (persistAudio) {
      addUnrecoveredAudio(rec.wavPath, rec.durationMs, settings.language);
      notify('error', 'Transcription failed. Saved to History for retry.');
    } else {
      notify('error', 'Transcription failed.');
    }
    setState('Failed');
    setTimeout(() => setState('Idle'), 1500);
    if (persistAudio) popRecovery(rec.id);
    pipelineActive = false;
    return;
  }

  if (persistAudio) popRecovery(rec.id);

  const processed = await postprocess(rawText, {
    smartFormatting: settings.smartFormatting,
    pressEnterCommand: settings.pressEnterCommand,
    replacements: getReplacements(),
    snippets: getSnippets(),
    cursorFileTagging: settings.cursorFileTagging
  });

  if (!processed.text.trim()) {
    setState('Done');
    setTimeout(() => setState('Idle'), 600);
    pipelineActive = false;
    return;
  }

  setState('Delivering');
  try {
    await deliverText(processed.text, {
      pasteEnabled: settings.pasteEnabled && cachedPermissionMode === 'full',
      preserveClipboard: settings.preserveClipboard,
      pressEnterAfter: processed.pressEnter,
      segments: processed.segments
    });
  } catch (err) {
    log(`pipeline_delivery_error:${String(err)}`);
  }

  lastTranscript = processed.text;
  if (flowBarWindow && !flowBarWindow.isDestroyed()) {
    flowBarWindow.webContents.send('voiceflow:last-transcript', processed.text);
  }

  const wordTokens = rawText.toLowerCase().split(/\W+/).filter(Boolean);
  bumpUsage(wordTokens);
  bumpStats(processed.text.split(/\s+/).filter(Boolean).length);

  addHistory(
    processed.text,
    rec.durationMs,
    settings.language,
    persistAudio ? rec.wavPath : undefined
  );

  setState('Done');
  setTimeout(() => setState('Idle'), 1500);
  pipelineActive = false;
}

function cleanupOrphans(): void {
  const dir = join(app.getPath('userData'), 'tmp');
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    const age = Date.now() - statSync(file).mtimeMs;
    if (age > 24 * 60 * 60 * 1000) rmSync(file, { force: true });
  }
}

async function startRecordingSession(): Promise<void> {
  if (state.current !== 'Idle' || !recorderBridge || pipelineActive) return;
  if (!whisperCliStatus.available) {
    notify('error', 'whisper-cli unavailable. Reinstall WisprVibe or add whisper-cpp to PATH.');
    return;
  }
  cancelRequested = false;
  const started = await recorderBridge.start();
  if (!started.ok) {
    notify('error', started.error ?? 'Could not start microphone.');
    setState('Idle');
    return;
  }
  setState('Recording');

  warningTimer = setTimeout(() => {
    if (state.current === 'Recording') {
      notify('warn', 'Dictation will end in 1 minute.');
    }
  }, WARNING_AT_MS);

  maxRecordingTimer = setTimeout(() => {
    if (state.current === 'Recording') {
      void runPipeline().catch((error) => {
        log(`pipeline_error:${String(error)}`);
        setState('Failed');
        setTimeout(() => setState('Idle'), 1200);
      }).finally(() => {
        toggleRecordingArmed = false;
      });
    }
  }, MAX_DICTATION_MS);
  log(`latency:recording_start:${Date.now()}`);
}

function stopRecordingSession(): void {
  if (state.current !== 'Recording') return;
  void runPipeline().catch((error) => {
    log(`pipeline_error:${String(error)}`);
    setState('Failed');
    setTimeout(() => setState('Idle'), 1200);
  }).finally(() => {
    toggleRecordingArmed = false;
  });
}

async function discardRecordingSession(): Promise<void> {
  if (state.current !== 'Recording') return;
  cancelRequested = true;
  clearTimers();
  if (recorderBridge) {
    try {
      await recorderBridge.cancel();
    } catch {
      // ignore
    }
  }
  setState('Idle');
}

async function cancelRecordingSession(): Promise<void> {
  toggleRecordingArmed = false;
  if (state.current !== 'Recording') return;
  notify('info', 'Cancelled');
  await discardRecordingSession();
}

async function retryHistoryItem(id: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const rec = findRecord(id);
  if (!rec || !rec.audioPath || !existsSync(rec.audioPath)) {
    return { ok: false, error: 'Audio not available' };
  }
  const settings = getSettings();
  try {
    assertPathInsideDir(rec.audioPath, ensureAudioDir());
    const raw = await queue.enqueue(
      rec.audioPath,
      currentModelPath,
      rec.language ?? settings.language,
      {
        prompt: buildWhisperPrompt(starredWords()),
        durationMs: rec.durationMs,
        preferServer: settings.keepModelLoaded
      },
      true
    );
    const processed = await postprocess(raw, {
      smartFormatting: settings.smartFormatting,
      pressEnterCommand: false,
      replacements: getReplacements(),
      snippets: getSnippets(),
      cursorFileTagging: false
    });
    updateRecord(id, { text: processed.text, recoverable: true });
    return { ok: true, text: processed.text };
  } catch (err) {
    log(`retry_error:${String(err)}`);
    return { ok: false, error: String(err) };
  }
}

function registerIpcHandlers(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.handle('voiceflow:get-state', () => state.current);
  ipcMain.handle('voiceflow:get-settings', () => getSettings());
  ipcMain.handle('voiceflow:set-settings', async (_e, next: Record<string, unknown>) => {
    const prev = getSettings();
    const merged = mergeValidatedSettings(prev, next);
    setSettings(merged);
    app.setLoginItemSettings({ openAtLogin: merged.launchAtLogin });
    if (next.modelName && String(next.modelName) !== prev.modelName) {
      currentModelPath = await ensureModel(merged.modelName);
      if (merged.keepModelLoaded) {
        void ensureWhisperServer(currentModelPath).catch(() => undefined);
      } else {
        void stopWhisperServer();
      }
    }
    if (next.keepModelLoaded !== undefined && merged.keepModelLoaded !== prev.keepModelLoaded) {
      if (merged.keepModelLoaded && currentModelPath) {
        void ensureWhisperServer(currentModelPath).catch(() => undefined);
      } else {
        void stopWhisperServer();
      }
    }
    if (next.hotkey && String(next.hotkey) !== prev.hotkey) {
      hotkeys.update(merged.hotkey);
    }
    if (next.language || next.languages) broadcastLanguage();
    return merged;
  });

  ipcMain.handle('voiceflow:get-history', () => getHistory());
  ipcMain.handle('voiceflow:history:delete', (_e, id: string) => {
    const rec = findRecord(id);
    if (rec?.audioPath && existsSync(rec.audioPath)) {
      try {
        assertPathInsideDir(rec.audioPath, ensureAudioDir());
        rmSync(rec.audioPath, { force: true });
      } catch {
        // ignore unsafe paths
      }
    }
    setHistory(getHistory().filter((x) => x.id !== id));
  });
  ipcMain.handle('voiceflow:history:clear', () => {
    const audioDir = ensureAudioDir();
    for (const rec of getHistory()) {
      if (rec.audioPath && existsSync(rec.audioPath)) {
        try {
          assertPathInsideDir(rec.audioPath, audioDir);
          rmSync(rec.audioPath, { force: true });
        } catch {
          // ignore
        }
      }
    }
    setHistory([]);
  });
  ipcMain.handle('voiceflow:history:retry', (_e, id: string) => retryHistoryItem(id));

  ipcMain.handle('voiceflow:dictionary:get', () => listDictionary());
  ipcMain.handle('voiceflow:dictionary:add', (_e, payload: { word: string; starred?: boolean }) =>
    addDictionaryEntry(payload.word, Boolean(payload.starred))
  );
  ipcMain.handle('voiceflow:dictionary:update', (_e, payload: { id: string; patch: Record<string, unknown> }) =>
    updateDictionaryEntry(payload.id, payload.patch as any)
  );
  ipcMain.handle('voiceflow:dictionary:delete', (_e, id: string) => {
    deleteDictionaryEntry(id);
  });

  ipcMain.handle('voiceflow:replacements:get', () => getReplacements());
  ipcMain.handle('voiceflow:replacements:save', (_e, items: any[]) => {
    setReplacements(items);
    return items;
  });

  ipcMain.handle('voiceflow:snippets:get', () => getSnippets());
  ipcMain.handle('voiceflow:snippets:save', (_e, items: any[]) => {
    setSnippets(items);
    return items;
  });

  ipcMain.handle('voiceflow:styles:get', () => getStyles());
  ipcMain.handle('voiceflow:styles:save', (_e, next: any) => {
    setStyles(next);
    return next;
  });

  ipcMain.handle('voiceflow:stats:get', () => getStats());

  ipcMain.handle('voiceflow:get-permissions', async () => {
    const diag = hotkeys.diagnostics();
    const hint = diag.listenerActive ? 'granted' as const : undefined;
    const snapshot = await getPermissionSnapshot({ inputMonitoringHint: hint });
    if (recorderBridge) {
      const micState = await recorderBridge.probeMicrophoneState();
      if (micState === 'granted' || micState === 'denied') snapshot.microphone = micState;
    }
    return snapshot;
  });
  ipcMain.handle('voiceflow:reload-permissions', async () => {
    const diag = hotkeys.diagnostics();
    const hint = diag.listenerActive ? 'granted' as const : undefined;
    const snapshot = await getPermissionSnapshot({ inputMonitoringHint: hint });
    if (recorderBridge) {
      const micState = await recorderBridge.probeMicrophoneState();
      if (micState === 'granted' || micState === 'denied') snapshot.microphone = micState;
    }
    return snapshot;
  });
  ipcMain.handle('voiceflow:request-mic', async () => {
    const allowedFromSystem = await requestMicrophone().catch(() => false);
    if (allowedFromSystem) return true;
    if (recorderBridge) return recorderBridge.requestMicrophoneAccess();
    return false;
  });
  ipcMain.handle('voiceflow:test-paste', async () => {
    await deliverText('WisprVibe paste test', { pasteEnabled: true, preserveClipboard: false });
    return true;
  });
  ipcMain.handle('voiceflow:request-accessibility', () => requestAccessibilityPrompt());

  ipcMain.on('voiceflow:open-privacy-pane', () => openSystemPrivacyPane());
  ipcMain.on('voiceflow:open-microphone-pane', () => openMicrophonePane());
  ipcMain.on('voiceflow:open-input-monitoring-pane', () => openInputMonitoringPane());
  ipcMain.on('voiceflow:open-accessibility-pane', () => openAccessibilityPane());

  ipcMain.handle('voiceflow:hotkey:reload', async () => {
    hotkeys.restartListener();
    notify('info', 'Keyboard listener reactivated. Press Fn to test.');
    return hotkeys.diagnostics();
  });

  ipcMain.handle('voiceflow:app:relaunch', () => {
    app.relaunch();
    app.exit(0);
  });

  ipcMain.on('voiceflow:welcome:show', () => showWelcome());

  ipcMain.handle('voiceflow:welcome:action', async (_e, action: string) => {
    switch (action) {
      case 'open-settings':
        showHubAt('settings');
        return true;
      case 'open-hub':
        showHubAt('home');
        return true;
      case 'open-input-monitoring':
        openInputMonitoringPane();
        return true;
      case 'open-accessibility':
        openAccessibilityPane();
        return true;
      case 'open-microphone':
        openMicrophonePane();
        return true;
      case 'open-dictionary':
        showHubAt('dictionary');
        return true;
      case 'open-snippets':
        showHubAt('snippets');
        return true;
      case 'start-dictation':
        showHubAt('home');
        void startRecordingSession();
        return true;
      case 'copy-install-command':
        clipboard.writeText('Build whisper.cpp with WHISPER_BUILD_SERVER=ON, then run: node scripts/bundle-whisper-win.mjs');
        notify('info', 'Copied whisper bundle instructions');
        return true;
      case 'open-brew':
        await shell.openExternal('https://brew.sh');
        return true;
      default:
        return false;
    }
  });

  ipcMain.on('voiceflow:dictation:start', () => {
    void startRecordingSession();
  });
  ipcMain.on('voiceflow:dictation:stop', () => stopRecordingSession());
  ipcMain.on('voiceflow:dictation:cancel', () => {
    void cancelRecordingSession();
  });

  ipcMain.handle('voiceflow:language:cycle', async () => {
    const settings = getSettings();
    const langs = settings.languages.length > 0 ? settings.languages : [settings.language];
    const idx = langs.indexOf(settings.language);
    const nextLang = langs[(idx + 1) % langs.length];
    const updated = { ...settings, language: nextLang };
    setSettings(updated);
    broadcastLanguage();
    return nextLang;
  });

  ipcMain.handle('voiceflow:transcript:copy-last', () => {
    if (lastTranscript) clipboard.writeText(lastTranscript);
    return lastTranscript;
  });

  ipcMain.handle('voiceflow:hotkey:capture', async () => {
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        hotkeys.cancelCapture();
        reject(new Error('Capture timeout'));
      }, 12_000);
      hotkeys.startCapture((key) => {
        clearTimeout(timer);
        resolve(key);
      });
    });
  });
  ipcMain.handle('voiceflow:hotkey:cancel-capture', () => {
    hotkeys.cancelCapture();
  });
  ipcMain.handle('voiceflow:hotkey:diagnostics', () => hotkeys.diagnostics());

  ipcMain.handle('voiceflow:whisper:status', () => whisperCliStatus);
  ipcMain.handle('voiceflow:whisper:recheck', async () => {
    whisperCliStatus = await warmupWhisperCli();
    if (whisperCliStatus.available && !currentModelPath) {
      try {
        currentModelPath = await ensureModel(getSettings().modelName);
      } catch (err) {
        log(`model_download_failed:${String(err)}`);
      }
    }
    return whisperCliStatus;
  });

  ipcMain.handle('voiceflow:model:status', () => ({
    name: getSettings().modelName,
    path: getModelPath(getSettings().modelName),
    ready: isModelReady(getSettings().modelName)
  }));
  ipcMain.handle('voiceflow:model:redownload', async () => {
    const name = getSettings().modelName;
    const path = getModelPath(name);
    try {
      if (existsSync(path)) rmSync(path, { force: true });
      currentModelPath = await ensureModel(name);
      notify('info', 'Whisper model downloaded.');
      return { ok: true, path: currentModelPath };
    } catch (err) {
      const msg = String(err);
      log(`model_redownload_failed:${msg}`);
      notify('error', `Model download failed: ${msg}`);
      return { ok: false, error: msg };
    }
  });
}

async function recoverOrphans(): Promise<void> {
  const queueItems = readRecoveryQueue();
  for (const item of queueItems) {
    if (!existsSync(item.audioPath)) {
      popRecovery(item.id);
      continue;
    }
    const stat = statSync(item.audioPath);
    addUnrecoveredAudio(item.audioPath, Date.now() - stat.mtimeMs, item.language);
    popRecovery(item.id);
  }
}

if (gotSingleInstanceLock) {
app.whenReady().then(async () => {
  cleanupOrphans();
  registerIpcHandlers();

  if (process.platform === 'win32') {
    app.setAppUserModelId('com.grish.wisprvibe');
    // Compile the SendKeys/.NET helpers now so the first paste is instant.
    prewarmAutomationWorker();
  }

  if (process.platform === 'darwin') {
    const dockIconPath = assetPath('icon.icns');
    if (existsSync(dockIconPath)) {
      app.dock?.setIcon(nativeImage.createFromPath(dockIconPath));
    }
  }

  flowBarWindow = createFlowBarWindow();
  hubWindow = createHubWindow();
  recreateRecorderWindow();

  recorderBridge!.onAmplitude((value) => {
    if (flowBarWindow && !flowBarWindow.isDestroyed()) {
      flowBarWindow.webContents.send('voiceflow:amplitude', value);
    }
  });

  // First launch (or after upgrade): show the welcome guide instead of jumping
  // straight into Settings. Returning users with permissions in order get
  // nothing pop up.
  const meta = getMeta();
  const isFirstLaunch = meta.welcomeShownAt === 0;
  const isVersionUpgrade = meta.appVersion !== app.getVersion();
  if (isFirstLaunch || isVersionUpgrade) {
    setTimeout(() => {
      showWelcome();
      setMeta({ welcomeShownAt: Date.now(), appVersion: app.getVersion() });
    }, 800);
  } else if (process.platform === 'win32') {
    // Windows users expect a window when launching from Start/Desktop.
    setTimeout(() => showHubAt('home'), 600);
  }

  setTimeout(() => {
    void getPermissionSnapshot().then(async (snapshot) => {
      const needsSetup =
        snapshot.microphone !== 'granted' ||
        snapshot.accessibility !== 'granted' ||
        snapshot.inputMonitoring !== 'granted';
      if (snapshot.microphone !== 'granted' && recorderBridge) {
        await recorderBridge.requestMicrophoneAccess();
      } else if (snapshot.microphone === 'granted' && recorderBridge) {
        await recorderBridge.prewarmMicrophone();
      }
      // Only auto-jump to Settings if we're past the welcome stage —
      // otherwise the welcome window opens behind it and gets buried.
      if (needsSetup && !isFirstLaunch && !isVersionUpgrade) {
        showHubAt('settings');
      }
      cachedPermissionMode = derivePermissionMode(snapshot);
    }).catch(() => undefined);
  }, 1200);

  trayRef = createTray({
    onOpenHome: () => showHubAt('home'),
    onOpenHistory: () => showHubAt('history'),
    onOpenDictionary: () => showHubAt('dictionary'),
    onOpenSettings: () => showHubAt('settings'),
    onStartDictation: () => { void startRecordingSession(); },
    onOpenWelcome: () => showWelcome()
  });

  const whisperCheck = await warmupWhisperCli();
  if (!whisperCheck.available) {
    log(`whisper_cli_unavailable:${whisperCheck.error ?? 'unknown'}:${whisperCheck.path}`);
    notify('error', 'Speech engine missing or blocked. Try reinstalling WisprVibe.');
  }
  whisperCliStatus = whisperCheck;
  try {
    currentModelPath = await ensureModel(getSettings().modelName);
    if (getSettings().keepModelLoaded) {
      void ensureWhisperServer(currentModelPath).catch((err) => {
        log(`whisper_server_start_failed:${String(err)}`);
      });
    }
  } catch (err) {
    log(`model_download_failed:${String(err)}`);
    notify('error', 'Could not download Whisper model. Check internet and try again.');
  }

  await recoverOrphans();
  pruneOldAudio(getSettings().audioRetentionDays);

  let lastDownAt = 0;
  let lastTapAt = 0;
  let recentTapCount = 0;
  const TAP_THRESHOLD_MS = 250;
  const DOUBLE_TAP_WINDOW_MS = 500;

  hotkeys.register(getSettings().hotkey, {
    onDown: () => {
      lastDownAt = Date.now();
      if (toggleRecordingArmed && state.current === 'Recording') {
        // Hands-free mode: any subsequent press stops recording
        stopRecordingSession();
        return;
      }
      if (state.current === 'Idle') {
        void startRecordingSession();
      }
    },
    onUp: () => {
      const duration = Date.now() - lastDownAt;
      if (toggleRecordingArmed) return; // hands-free: ignore release
      if (duration < TAP_THRESHOLD_MS) {
        // Short tap — discard recording and count tap
        void discardRecordingSession();
        const now = Date.now();
        if (now - lastTapAt > DOUBLE_TAP_WINDOW_MS) recentTapCount = 0;
        recentTapCount += 1;
        lastTapAt = now;
        if (recentTapCount >= 2) {
          recentTapCount = 0;
          toggleRecordingArmed = true;
          notify('info', 'Hands-free mode — tap again to stop');
          // Brief delay so the cancel completes before starting fresh
          setTimeout(() => {
            if (state.current === 'Idle') void startRecordingSession();
          }, 200);
        }
        return;
      }
      // Normal release after PTT — finalize and transcribe
      recentTapCount = 0;
      stopRecordingSession();
    },
    onCancel: () => {
      recentTapCount = 0;
      toggleRecordingArmed = false;
      void cancelRecordingSession();
    }
  });

  hotkeys.onKeyEvent((evt) => {
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.webContents.send('voiceflow:key-event', evt);
    }
  });

  onModelProgress((info) => {
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.webContents.send('voiceflow:model-progress', info);
    }
  });

  // If we never receive a key event in the first 6s after start, the
  // MacKeyServer was very likely launched before Input Monitoring was granted.
  // Auto-restart it once. After that, the user can click "Reactivate listener".
  setTimeout(() => {
    const diag = hotkeys.diagnostics();
    if (diag.lastEventAt === 0 && diag.startupOk) {
      log('hotkey_auto_restart:no_events_after_6s');
      hotkeys.restartListener();
    }
  }, 6000);

  // Watch the Accessibility permission. When it flips from denied to granted
  // (e.g. user toggled it in System Settings), the cached state inside Electron
  // updates lazily — push the snapshot to the Hub so the badges refresh.
  let lastAccessibility: string | null = null;
  let lastListenerActive = false;
  setInterval(async () => {
    const diag = hotkeys.diagnostics();
    const snap = await getPermissionSnapshot({
      inputMonitoringHint: diag.listenerActive ? 'granted' : undefined
    }).catch(() => null);
    if (!snap) return;
    cachedPermissionMode = derivePermissionMode(snap);
    if (snap.accessibility !== lastAccessibility || diag.listenerActive !== lastListenerActive) {
      lastAccessibility = snap.accessibility;
      lastListenerActive = diag.listenerActive;
      if (hubWindow && !hubWindow.isDestroyed()) {
        hubWindow.webContents.send('voiceflow:permissions', snap);
      }
    }
  }, 2500);

  broadcastLanguage();

  powerMonitor.on('resume', () => log(`latency:resume:${Date.now()}`));

  app.on('activate', () => showHubAt('home'));
  });
}

app.on('window-all-closed', () => {
  // tray app — keep running
});

app.on('before-quit', () => {
  clearTimers();
  void stopWhisperServer();
  stopAutomationWorker();
  for (const win of [flowBarWindow, hubWindow, recorderWindow, welcomeWindow]) {
    if (win && !win.isDestroyed()) {
      win.removeAllListeners('close');
      win.close();
    }
  }
  trayRef?.destroy();
  trayRef = null;
});
