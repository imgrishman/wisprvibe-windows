import React, { useEffect, useState } from 'react';
import { buttonGhost, buttonPrimary, card, colors, input, sectionSubtitle, sectionTitle } from '../theme';

interface SettingsState {
  hotkey: string;
  language: string;
  languages: string[];
  pasteEnabled: boolean;
  preserveClipboard: boolean;
  saveHistory: boolean;
  retentionCount: number;
  audioRetentionDays: number;
  launchAtLogin: boolean;
  pushToTalk: boolean;
  smartFormatting: boolean;
  pressEnterCommand: boolean;
  privacyMode: boolean;
  flowBarVisible: boolean;
  keepModelLoaded: boolean;
  cursorFileTagging: boolean;
}

const defaults: SettingsState = {
  hotkey: 'FN',
  language: 'en',
  languages: ['en'],
  pasteEnabled: true,
  preserveClipboard: true,
  saveHistory: true,
  retentionCount: 200,
  audioRetentionDays: 14,
  launchAtLogin: false,
  pushToTalk: true,
  smartFormatting: true,
  pressEnterCommand: true,
  privacyMode: false,
  flowBarVisible: true,
  keepModelLoaded: true,
  cursorFileTagging: true
};

const COMMON_LANGS: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'hi', label: 'Hindi' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ru', label: 'Russian' },
  { code: 'ar', label: 'Arabic' }
];

export function SettingsSection() {
  const [s, setS] = useState<SettingsState>(defaults);
  const [permissions, setPermissions] = useState<Record<string, string>>({});
  const [status, setStatus] = useState('');
  const [hotkeyCapturing, setHotkeyCapturing] = useState(false);
  const [recentKeys, setRecentKeys] = useState<{ name: string; state: string; ts: number }[]>([]);
  const [diagnostics, setDiagnostics] = useState<{ listenerActive: boolean; startupOk: boolean; startupError: string | null; lastEventAt?: number } | null>(null);
  const [whisper, setWhisper] = useState<{ available: boolean; path: string; error?: string } | null>(null);
  const [model, setModel] = useState<{ name: string; path: string; ready: boolean } | null>(null);
  const [modelProgress, setModelProgress] = useState<{ downloadedBytes: number; totalBytes: number } | null>(null);
  const [modelDownloading, setModelDownloading] = useState(false);

  const refresh = async () => {
    const next = await window.voiceFlow?.getSettings();
    const p = await window.voiceFlow?.getPermissions();
    const d = await window.voiceFlow?.hotkeyDiagnostics();
    const w = await window.voiceFlow?.whisperStatus();
    const m = await window.voiceFlow?.modelStatus();
    if (next) setS({ ...defaults, ...(next as Partial<SettingsState>) });
    if (p) setPermissions(p);
    if (d) setDiagnostics(d);
    if (w) setWhisper(w);
    if (m) setModel(m);
  };
  useEffect(() => { void refresh(); }, []);

  useEffect(() => {
    window.voiceFlow?.onKeyEvent((evt) => {
      setRecentKeys((prev) => [evt, ...prev].slice(0, 10));
    });
    window.voiceFlow?.onPermissionsChange((snapshot) => {
      setPermissions(snapshot as Record<string, string>);
    });
    window.voiceFlow?.onModelProgress((info) => {
      if (info.kind === 'start') {
        setModelDownloading(true);
        setModelProgress({ downloadedBytes: 0, totalBytes: info.totalBytes ?? 0 });
      } else if (info.kind === 'progress') {
        setModelProgress({ downloadedBytes: info.downloadedBytes ?? 0, totalBytes: info.totalBytes ?? 0 });
      } else if (info.kind === 'done' || info.kind === 'error') {
        setModelDownloading(false);
        setModelProgress(null);
        void window.voiceFlow?.modelStatus().then((m) => m && setModel(m));
      }
    });
    const id = setInterval(() => {
      void window.voiceFlow?.hotkeyDiagnostics().then((d) => d && setDiagnostics(d));
      void window.voiceFlow?.reloadPermissions().then((p) => p && setPermissions(p));
    }, 2500);
    return () => clearInterval(id);
  }, []);

  const reloadListener = async () => {
    const d = await window.voiceFlow?.reloadHotkeyListener();
    if (d) setDiagnostics(d);
    flash('Listener reactivated. Press Fn to test.');
  };

  const relaunch = async () => {
    await window.voiceFlow?.relaunchApp();
  };

  const captureHotkey = async () => {
    setHotkeyCapturing(true);
    try {
      const captured = await window.voiceFlow?.captureHotkey();
      if (captured) await update('hotkey', captured);
    } catch {
      flash('Capture timed out');
    } finally {
      setHotkeyCapturing(false);
    }
  };

  const cancelCapture = async () => {
    setHotkeyCapturing(false);
    await window.voiceFlow?.cancelHotkeyCapture();
  };

  const update = async <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => {
    try {
      const updated = await window.voiceFlow?.setSettings({ [key]: value });
      if (updated) setS({ ...defaults, ...(updated as Partial<SettingsState>) });
      flash('Saved');
    } catch {
      flash('Failed to save', true);
    }
  };

  const flash = (msg: string, error = false) => {
    setStatus(msg);
    setTimeout(() => setStatus(''), 1200);
  };

  const toggleLanguage = async (code: string) => {
    const list = s.languages.includes(code)
      ? s.languages.filter((c) => c !== code)
      : [...s.languages, code];
    if (list.length === 0) return;
    const next = { ...s, languages: list, language: list.includes(s.language) ? s.language : list[0] };
    setS(next);
    await window.voiceFlow?.setSettings({ languages: list, language: next.language });
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', paddingBottom: 60 }}>
      <h1 style={sectionTitle}>Settings</h1>
      <p style={sectionSubtitle}>Configure permissions, hotkey, and dictation behavior.</p>

      <Group title="Transcription engine">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, marginBottom: 10 }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: whisper?.available ? colors.good : colors.bad
          }} />
          {whisper?.available
            ? <span>whisper-cli ready · <span style={{ color: colors.textFaint, fontFamily: '"SF Mono", monospace', fontSize: 12 }}>{whisper.path}</span></span>
            : <span>whisper-cli not found{whisper?.error ? ` (${whisper.error})` : ''}. Install: <code style={{ background: colors.bgInput, padding: '2px 6px', borderRadius: 4 }}>brew install whisper-cpp</code></span>
          }
          <button onClick={async () => {
            const w = await window.voiceFlow?.whisperRecheck();
            if (w) setWhisper(w);
          }} style={{ ...buttonGhost, height: 28, fontSize: 12, marginLeft: 'auto' }}>Recheck</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, paddingTop: 10, borderTop: `1px solid ${colors.border}` }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: model?.ready ? colors.good : colors.bad
          }} />
          {modelDownloading ? (
            <span>
              Downloading model
              {modelProgress && modelProgress.totalBytes > 0
                ? ` · ${(modelProgress.downloadedBytes / 1e6).toFixed(1)} / ${(modelProgress.totalBytes / 1e6).toFixed(1)} MB (${Math.round((modelProgress.downloadedBytes / modelProgress.totalBytes) * 100)}%)`
                : modelProgress ? ` · ${(modelProgress.downloadedBytes / 1e6).toFixed(1)} MB` : ''}
            </span>
          ) : model?.ready ? (
            <span>
              Model ready · <span style={{ color: colors.textFaint, fontFamily: '"SF Mono", monospace', fontSize: 12 }}>{model.name}</span>
            </span>
          ) : (
            <span style={{ color: colors.bad }}>
              Model missing or corrupted. Click Re-download.
            </span>
          )}
          <button
            disabled={modelDownloading}
            onClick={async () => {
              setModelDownloading(true);
              const r = await window.voiceFlow?.redownloadModel();
              if (r && !r.ok) flash(r.error ?? 'Download failed', true);
              else flash('Model downloaded');
              const m = await window.voiceFlow?.modelStatus();
              if (m) setModel(m);
              setModelDownloading(false);
            }}
            style={{ ...buttonGhost, height: 28, fontSize: 12, marginLeft: 'auto', opacity: modelDownloading ? 0.5 : 1 }}
          >{model?.ready ? 'Re-download' : 'Download'}</button>
        </div>
      </Group>

      <Group title="Permissions">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
          <PermBadge label="Microphone" value={permissions.microphone} />
          <PermBadge label="Input Monitoring" value={diagnostics?.listenerActive ? 'granted' : permissions.inputMonitoring} />
          <PermBadge label="Accessibility" value={permissions.accessibility} />
        </div>

        {(permissions.accessibility !== 'granted' || !diagnostics?.listenerActive) && (
          <div style={{
            ...card,
            padding: 12,
            background: 'rgba(245,166,35,0.08)',
            borderColor: 'rgba(245,166,35,0.4)',
            fontSize: 13,
            color: colors.textMuted,
            marginBottom: 12
          }}>
            <strong style={{ color: colors.text }}>Just enabled the toggle in System Settings?</strong>
            <div style={{ marginTop: 4, marginBottom: 10 }}>
              macOS only delivers events to processes started <em>after</em> a permission was granted. Click <strong>Reactivate listener</strong> for Input Monitoring, or <strong>Relaunch WisprVibe</strong> for any permission to take full effect.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={reloadListener} style={buttonPrimary}>Reactivate listener</button>
              <button onClick={relaunch} style={buttonGhost}>Relaunch WisprVibe</button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={async () => {
            await window.voiceFlow?.requestMicrophone();
            await refresh();
          }} style={buttonGhost}>Request Microphone</button>
          <button onClick={async () => {
            await window.voiceFlow?.requestAccessibility();
            await refresh();
          }} style={buttonGhost}>Request Accessibility</button>
          <button onClick={() => window.voiceFlow?.openInputMonitoringPane()} style={buttonGhost}>Input Monitoring</button>
          <button onClick={() => window.voiceFlow?.openAccessibilityPane()} style={buttonGhost}>Accessibility Pane</button>
          <button onClick={() => window.voiceFlow?.openMicrophonePane()} style={buttonGhost}>Microphone Pane</button>
          <button onClick={() => window.voiceFlow?.openPrivacyPane()} style={buttonGhost}>Privacy Pane</button>
          <button onClick={() => window.voiceFlow?.testPaste()} style={buttonGhost}>Test paste</button>
          <button onClick={reloadListener} style={buttonGhost}>Reactivate listener</button>
          <button onClick={relaunch} style={buttonGhost}>Relaunch app</button>
        </div>
      </Group>

      <Group title="Shortcuts">
        <Row label="Dictation hotkey" hint="Hold to dictate. Double-tap to start hands-free mode. Capture works for any key including Fn.">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{
              ...input,
              width: 'auto',
              minWidth: 200,
              display: 'flex',
              alignItems: 'center',
              fontWeight: 600,
              fontFamily: '"SF Mono", ui-monospace, monospace',
              color: hotkeyCapturing ? colors.warn : colors.text,
              borderColor: hotkeyCapturing ? colors.warn : colors.border
            }}>
              {hotkeyCapturing ? 'Press any key...' : s.hotkey}
            </div>
            {hotkeyCapturing ? (
              <button onClick={cancelCapture} style={buttonGhost}>Cancel</button>
            ) : (
              <button onClick={captureHotkey} style={buttonGhost}>Capture</button>
            )}
            <button onClick={() => update('hotkey', 'FN')} style={buttonGhost} title="Reset to Fn key">Fn</button>
            <button onClick={() => update('hotkey', 'RIGHT ALT')} style={buttonGhost} title="Reset to Right Alt">Right Alt</button>
          </div>
        </Row>
        <Row label="Push-to-talk preferred" hint="Hold the hotkey to record. Double-tap toggles hands-free.">
          <Toggle on={s.pushToTalk} onChange={(v) => update('pushToTalk', v)} />
        </Row>

        <div style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}`, marginTop: 4 }}>
          <div style={{ fontSize: 12, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
            Live key diagnostics
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 13 }}>
            <span style={{
              width: 8, height: 8, borderRadius: '50%',
              background: diagnostics?.listenerActive ? colors.good : colors.warn
            }} />
            {diagnostics?.listenerActive
              ? 'Listener is receiving key events.'
              : diagnostics?.startupError ?? 'Waiting for key events...'}
          </div>
          {!diagnostics?.listenerActive && (
            <div style={{
              ...card,
              padding: 12,
              background: 'rgba(245,166,35,0.05)',
              borderColor: 'rgba(245,166,35,0.4)',
              fontSize: 12,
              color: colors.textMuted,
              marginBottom: 10
            }}>
              <strong style={{ color: colors.text }}>Not detecting keys?</strong>
              <ol style={{ margin: '6px 0 0 16px', padding: 0 }}>
                <li>Open System Settings → Privacy &amp; Security → Input Monitoring.</li>
                <li>Enable WisprVibe (toggle on). If not listed, click Open Input Monitoring below to add it.</li>
                <li>If you previously approved an older build, remove and re-add WisprVibe.</li>
                <li>Click <strong>Reactivate listener</strong> below — no need to quit the app.</li>
              </ol>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button onClick={reloadListener} style={{ ...buttonPrimary, height: 30, fontSize: 12 }}>Reactivate listener</button>
                <button onClick={() => window.voiceFlow?.openInputMonitoringPane()} style={{ ...buttonGhost, height: 30, fontSize: 12 }}>Open Input Monitoring</button>
              </div>
            </div>
          )}
          <div style={{
            background: colors.bgInput,
            border: `1px solid ${colors.border}`,
            borderRadius: 8,
            padding: 10,
            minHeight: 120,
            fontFamily: '"SF Mono", ui-monospace, monospace',
            fontSize: 12,
            color: colors.textMuted,
            display: 'flex',
            flexDirection: 'column',
            gap: 4
          }}>
            {recentKeys.length === 0 && <span style={{ color: colors.textFaint }}>Press any key to verify detection...</span>}
            {recentKeys.map((k, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: k.state === 'DOWN' ? colors.accent : colors.textMuted }}>
                  {k.state === 'DOWN' ? '↓' : '↑'} {k.name}
                </span>
                <span style={{ color: colors.textFaint }}>{new Date(k.ts).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      </Group>

      <Group title="Language">
        <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>
          Selected languages can be cycled from the Flow Bar. Click to toggle.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {COMMON_LANGS.map((l) => {
            const on = s.languages.includes(l.code);
            return (
              <button
                key={l.code}
                onClick={() => toggleLanguage(l.code)}
                style={{
                  height: 32,
                  padding: '0 12px',
                  borderRadius: 999,
                  border: `1px solid ${on ? colors.accent : colors.border}`,
                  background: on ? 'rgba(122,168,255,0.1)' : 'transparent',
                  color: on ? colors.text : colors.textMuted,
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >{l.label} <span style={{ marginLeft: 4, color: colors.textFaint }}>{l.code}</span></button>
            );
          })}
        </div>
      </Group>

      <Group title="Dictation">
        <Row label="Auto-paste after transcription" hint="Pastes into the focused text field automatically.">
          <Toggle on={s.pasteEnabled} onChange={(v) => update('pasteEnabled', v)} />
        </Row>
        <Row label="Restore clipboard after paste" hint="Restores whatever was on your clipboard before dictating.">
          <Toggle on={s.preserveClipboard} onChange={(v) => update('preserveClipboard', v)} />
        </Row>
        <Row label='"press enter" voice command' hint="Saying 'press enter' at the end auto-submits messages.">
          <Toggle on={s.pressEnterCommand} onChange={(v) => update('pressEnterCommand', v)} />
        </Row>
        <Row label="Smart formatting" hint='Apply "new line", "new paragraph", "first/second/third" patterns.'>
          <Toggle on={s.smartFormatting} onChange={(v) => update('smartFormatting', v)} />
        </Row>
        <Row label="Show Flow Bar" hint="The pill at the bottom of your screen during dictation.">
          <Toggle on={s.flowBarVisible} onChange={(v) => update('flowBarVisible', v)} />
        </Row>
        <Row label="Keep model loaded (~2GB RAM)" hint="Faster transcription by keeping Whisper in memory. Turn off on low-RAM Macs.">
          <Toggle on={s.keepModelLoaded} onChange={(v) => update('keepModelLoaded', v)} />
        </Row>
        <Row label="Cursor file @-mentions" hint='In Cursor, spoken file names like "orb.tsx" become real @-mentions.'>
          <Toggle on={s.cursorFileTagging} onChange={(v) => update('cursorFileTagging', v)} />
        </Row>
      </Group>

      <Group title="Privacy and storage">
        <Row label="Save history" hint="Keep transcripts on this device.">
          <Toggle on={s.saveHistory} onChange={(v) => update('saveHistory', v)} />
        </Row>
        <Row label="Privacy mode" hint="Disable history entirely. Audio is deleted immediately after transcription.">
          <Toggle on={s.privacyMode} onChange={(v) => update('privacyMode', v)} />
        </Row>
        <Row label="History retention count" hint="Maximum stored transcripts.">
          <input
            type="number"
            min={10}
            max={2000}
            value={s.retentionCount}
            onChange={(e) => update('retentionCount', Math.max(10, Math.min(2000, Number(e.target.value) || 200)))}
            style={{ ...input, width: 100 }}
          />
        </Row>
        <Row label="Audio retention (days)" hint="Recoverable audio is deleted after this many days.">
          <input
            type="number"
            min={0}
            max={90}
            value={s.audioRetentionDays}
            onChange={(e) => update('audioRetentionDays', Math.max(0, Math.min(90, Number(e.target.value) || 14)))}
            style={{ ...input, width: 100 }}
          />
        </Row>
      </Group>

      <Group title="System">
        <Row label="Launch at login">
          <Toggle on={s.launchAtLogin} onChange={(v) => update('launchAtLogin', v)} />
        </Row>
      </Group>

      <div style={{
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        background: colors.bgPanel,
        padding: '10px 18px',
        borderRadius: 999,
        border: `1px solid ${colors.border}`,
        fontSize: 13,
        color: colors.good,
        opacity: status ? 1 : 0,
        transition: 'opacity 200ms',
        pointerEvents: 'none'
      }}>{status}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ ...card, marginBottom: 16, padding: 18 }}>
      <h2 style={{ fontSize: 14, fontWeight: 600, color: colors.textMuted, margin: '0 0 12px', textTransform: 'uppercase', letterSpacing: 0.5 }}>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 0',
      borderTop: `1px solid ${colors.border}`,
      gap: 16
    }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>{label}</div>
        {hint && <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{hint}</div>}
      </div>
      <div style={{ flexShrink: 0 }}>{children}</div>
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      style={{
        width: 38,
        height: 22,
        borderRadius: 999,
        border: 'none',
        background: on ? colors.accent : 'rgba(255,255,255,0.1)',
        cursor: 'pointer',
        position: 'relative',
        transition: 'background 160ms'
      }}
    >
      <div style={{
        width: 18,
        height: 18,
        borderRadius: '50%',
        background: '#fff',
        position: 'absolute',
        top: 2,
        left: on ? 18 : 2,
        transition: 'left 160ms'
      }} />
    </button>
  );
}

function PermBadge({ label, value }: { label: string; value?: string }) {
  const v = value ?? 'unknown';
  const color = v === 'granted' ? colors.good : v === 'denied' ? colors.bad : colors.warn;
  return (
    <div style={{ ...card, padding: 12, borderColor: colors.border }}>
      <div style={{ fontSize: 11, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 600, color }}>{v}</div>
    </div>
  );
}
