import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { colors } from './theme';
import { HomeSection } from './sections/Home';
import { HistorySection } from './sections/History';
import { DictionarySection } from './sections/Dictionary';
import { SnippetsSection } from './sections/Snippets';
import { StylesSection } from './sections/Styles';
import { InsightsSection } from './sections/Insights';
import { SettingsSection } from './sections/Settings';

type Section = 'home' | 'history' | 'dictionary' | 'snippets' | 'styles' | 'insights' | 'settings';

const NAV: { id: Section; label: string; icon: (active: boolean) => JSX.Element }[] = [
  { id: 'home', label: 'Home', icon: (a) => <HomeIcon active={a} /> },
  { id: 'history', label: 'History', icon: (a) => <HistoryIcon active={a} /> },
  { id: 'dictionary', label: 'Dictionary', icon: (a) => <DictIcon active={a} /> },
  { id: 'snippets', label: 'Snippets', icon: (a) => <SnipIcon active={a} /> },
  { id: 'styles', label: 'Styles', icon: (a) => <StyleIcon active={a} /> },
  { id: 'insights', label: 'Insights', icon: (a) => <InsightIcon active={a} /> },
  { id: 'settings', label: 'Settings', icon: (a) => <GearIcon active={a} /> }
];

function Hub() {
  const initial = ((): Section => {
    const hash = window.location.hash.replace('#', '') as Section;
    if (NAV.some((n) => n.id === hash)) return hash;
    return 'home';
  })();
  const [section, setSection] = useState<Section>(initial);
  const [bridgeReady, setBridgeReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tryConnect = async () => {
      try {
        await window.voiceFlow?.getSettings();
        if (!cancelled) setBridgeReady(true);
      } catch {
        setTimeout(tryConnect, 600);
      }
    };
    void tryConnect();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '') as Section;
      if (NAV.some((n) => n.id === h)) setSection(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: Section) => {
    setSection(next);
    window.location.hash = next;
  };

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '232px 1fr',
      height: '100vh',
      background: colors.bg
    }}>
      <aside style={{
        background: '#08090d',
        borderRight: `1px solid ${colors.border}`,
        paddingTop: 38,
        paddingBottom: 18,
        paddingLeft: 14,
        paddingRight: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        // Draggable region for the macOS hidden title bar — clicking the
        // sidebar header drags the whole window. Buttons reset this below.
        WebkitAppRegion: 'drag'
      } as React.CSSProperties}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 10px 16px',
          borderBottom: `1px solid ${colors.border}`,
          marginBottom: 10
        }}>
          <Logo />
          <div style={{ fontWeight: 700, letterSpacing: -0.2 }}>WisprVibe</div>
        </div>

        {NAV.map((n) => {
          const active = section === n.id;
          return (
            <button
              key={n.id}
              onClick={() => navigate(n.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
                padding: '9px 12px',
                borderRadius: 10,
                border: 'none',
                background: active ? colors.accentSoft : 'transparent',
                color: active ? colors.text : colors.textMuted,
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: active ? 600 : 500,
                textAlign: 'left',
                transition: 'background 120ms, color 120ms',
                WebkitAppRegion: 'no-drag'
              } as React.CSSProperties}
              onMouseEnter={(e) => {
                if (!active) (e.currentTarget.style.background = 'rgba(255,255,255,0.03)');
              }}
              onMouseLeave={(e) => {
                if (!active) (e.currentTarget.style.background = 'transparent');
              }}
            >
              {n.icon(active)}
              {n.label}
            </button>
          );
        })}

        <div style={{ flex: 1 }} />
        <div style={{
          fontSize: 11,
          color: colors.textFaint,
          padding: '8px 10px',
          borderTop: `1px solid ${colors.border}`,
          marginTop: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}>
          <span style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: bridgeReady ? colors.good : colors.warn
          }} />
          {bridgeReady ? 'Connected' : 'Connecting...'}
        </div>
      </aside>

      <main style={{ overflow: 'auto', padding: '32px 40px', WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        {section === 'home' && <HomeSection onNavigate={navigate} />}
        {section === 'history' && <HistorySection />}
        {section === 'dictionary' && <DictionarySection />}
        {section === 'snippets' && <SnippetsSection />}
        {section === 'styles' && <StylesSection />}
        {section === 'insights' && <InsightsSection />}
        {section === 'settings' && <SettingsSection />}
      </main>
    </div>
  );
}

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="wv-wave" x1="4" y1="10" x2="28" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ff4fb3" />
          <stop offset="1" stopColor="#ff8a3d" />
        </linearGradient>
      </defs>
      <path
        d="M4 17 C 8 9, 12 9, 15 16 C 18 23, 22 23, 25 16 C 27 11, 29 11, 30 14"
        stroke="url(#wv-wave)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="9" cy="11" r="1.5" fill="#ff4fb3" />
      <circle cx="24" cy="22" r="1.5" fill="#ff8a3d" />
    </svg>
  );
}

function navIcon(path: React.ReactNode, active: boolean) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={active ? colors.accent : colors.textMuted} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {path}
    </svg>
  );
}

const HomeIcon = ({ active }: { active: boolean }) =>
  navIcon(<><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></>, active);
const HistoryIcon = ({ active }: { active: boolean }) =>
  navIcon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, active);
const DictIcon = ({ active }: { active: boolean }) =>
  navIcon(<><path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z" /><path d="M19 17H6" /></>, active);
const SnipIcon = ({ active }: { active: boolean }) =>
  navIcon(<><path d="M4 7h16" /><path d="M4 12h10" /><path d="M4 17h13" /><path d="M19 11l3 3-3 3" /></>, active);
const StyleIcon = ({ active }: { active: boolean }) =>
  navIcon(<><path d="M4 20l5-1 11-11-4-4L5 15z" /><path d="M14 6l4 4" /></>, active);
const InsightIcon = ({ active }: { active: boolean }) =>
  navIcon(<><path d="M4 19h16" /><path d="M7 16V9" /><path d="M12 16V5" /><path d="M17 16v-4" /></>, active);
const GearIcon = ({ active }: { active: boolean }) =>
  navIcon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a7.97 7.97 0 0 0 0-6l2-1.2-2-3.4-2.3 1A8 8 0 0 0 14 3.2L13.5 1h-3l-.5 2.2A8 8 0 0 0 7 5.4l-2.3-1-2 3.4L4.6 9a7.97 7.97 0 0 0 0 6l-2 1.2 2 3.4 2.3-1A8 8 0 0 0 10 20.8l.5 2.2h3l.5-2.2a8 8 0 0 0 3-1.6l2.3 1 2-3.4z" /></>, active);

createRoot(document.getElementById('root')!).render(<Hub />);
