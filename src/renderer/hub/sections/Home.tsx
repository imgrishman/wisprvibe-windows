import React, { useEffect, useMemo, useState } from 'react';
import { card, colors, sectionTitle, sectionSubtitle } from '../theme';

interface HistoryRow { id: string; text: string; ts: number; durationMs: number; language?: string }

function timeOfDayGreeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good night';
}

function formatHotkey(key: string): string {
  if (!key) return 'FN';
  return key.toUpperCase().replace('LEFT ALT', '⌥').replace('RIGHT ALT', '⌥');
}

function fmtNumber(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

export function HomeSection({ onNavigate }: { onNavigate: (s: any) => void }) {
  const [hotkey, setHotkey] = useState('FN');
  const [recent, setRecent] = useState<HistoryRow[]>([]);
  const [stats, setStats] = useState({ totalWords: 0, totalSessions: 0, lastDictationAt: 0 });
  const [permissions, setPermissions] = useState<Record<string, string>>({});

  const load = async () => {
    const [s, h, st, p] = await Promise.all([
      window.voiceFlow?.getSettings(),
      window.voiceFlow?.getHistory(),
      window.voiceFlow?.getStats(),
      window.voiceFlow?.getPermissions()
    ]);
    if (s?.hotkey) setHotkey(String(s.hotkey));
    if (h) setRecent((h as HistoryRow[]).slice(0, 5));
    if (st) setStats(st);
    if (p) setPermissions(p);
  };

  useEffect(() => {
    void load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, []);

  const wpm = useMemo(() => {
    if (recent.length === 0) return 0;
    const totalMs = recent.reduce((acc, r) => acc + r.durationMs, 0);
    const totalWords = recent.reduce((acc, r) => acc + (r.text?.split(/\s+/).filter(Boolean).length ?? 0), 0);
    if (totalMs === 0) return 0;
    return Math.round((totalWords / (totalMs / 1000)) * 60);
  }, [recent]);

  const greeting = timeOfDayGreeting();
  const permsOk = permissions.microphone === 'granted' && permissions.accessibility === 'granted';

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 24, maxWidth: 1100, margin: '0 auto' }}>
      <div>
        <h1 style={sectionTitle}>{greeting}</h1>
        <p style={sectionSubtitle}>
          Press <Kbd>{formatHotkey(hotkey)}</Kbd> anywhere to dictate. Speak naturally — release to paste.
        </p>

        {!permsOk && (
          <div style={{
            ...card,
            borderColor: colors.warn,
            background: 'rgba(245,166,35,0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20
          }}>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Setup not complete</div>
              <div style={{ color: colors.textMuted, fontSize: 13 }}>
                WisprVibe needs microphone and accessibility permissions to dictate everywhere.
              </div>
            </div>
            <button onClick={() => onNavigate('settings')} style={{
              height: 36,
              padding: '0 14px',
              borderRadius: 10,
              background: colors.warn,
              border: 'none',
              color: '#0a0b0f',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer'
            }}>Finish setup</button>
          </div>
        )}

        <div style={{ ...card, marginBottom: 20, background: 'linear-gradient(135deg, rgba(122,168,255,0.07), rgba(95,227,169,0.04))' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Try it now</div>
              <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 6 }}>Click into any text field and hold {formatHotkey(hotkey)}.</div>
              <div style={{ color: colors.textMuted, fontSize: 13 }}>
                The Flow Bar appears at the bottom of your screen with a live waveform. Release to paste.
              </div>
            </div>
            <button
              onClick={() => window.voiceFlow?.showWelcome?.()}
              style={{
                height: 32,
                padding: '0 14px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                background: 'rgba(255,255,255,0.04)',
                color: colors.textMuted,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
              title="Open welcome guide"
            >Welcome guide</button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ fontSize: 16, margin: 0, fontWeight: 600 }}>Recent activity</h2>
          <button onClick={() => onNavigate('history')} style={{
            background: 'transparent',
            border: 'none',
            color: colors.textMuted,
            fontSize: 13,
            cursor: 'pointer'
          }}>View all</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {recent.length === 0 ? (
            <div style={{ ...card, color: colors.textMuted, fontSize: 13 }}>No dictations yet. Try the hotkey to start.</div>
          ) : recent.map((r) => (
            <div key={r.id} style={{
              ...card,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 6
            }}>
              <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{r.text}</div>
              <div style={{ fontSize: 11, color: colors.textFaint, display: 'flex', gap: 12 }}>
                <span>{new Date(r.ts).toLocaleString()}</span>
                <span>{Math.round(r.durationMs / 100) / 10}s</span>
                {r.language && <span>{r.language}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <StatCard label="Words dictated" value={fmtNumber(stats.totalWords)} comparison={comparisonFor(stats.totalWords)} />
        <StatCard label="Words per minute" value={String(wpm)} comparison={wpm > 0 ? `Recent average` : 'No data yet'} />
        <StatCard label="Sessions" value={String(stats.totalSessions)} comparison={stats.lastDictationAt ? `Last ${timeAgo(stats.lastDictationAt)}` : ' '} />
      </div>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd style={{
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 6,
      background: colors.bgPanel,
      border: `1px solid ${colors.borderStrong}`,
      fontSize: 12,
      fontFamily: '"SF Mono", ui-monospace, monospace',
      color: colors.text
    }}>{children}</kbd>
  );
}

function StatCard({ label, value, comparison }: { label: string; value: string; comparison: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 11, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: -0.5 }}>{value}</div>
      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>{comparison}</div>
    </div>
  );
}

function comparisonFor(words: number): string {
  if (words < 50) return 'Just getting started';
  if (words < 500) return 'A thank-you note';
  if (words < 2000) return 'A news article';
  if (words < 8000) return 'A short film script';
  if (words < 50000) return 'A novella';
  return 'A novel';
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
