import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

type AppState = 'Idle' | 'Recording' | 'FinalizingAudio' | 'Transcribing' | 'Delivering' | 'Done' | 'Failed';

const BAR_COUNT = 28;

function useAmplitudeBars(state: AppState) {
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(0));
  const targetRef = useRef<number[]>(Array(BAR_COUNT).fill(0));
  const rafRef = useRef(0);

  useEffect(() => {
    let lastShift = 0;
    window.voiceFlow?.onAmplitude((value: number) => {
      const now = performance.now();
      const boosted = Math.min(1, Math.max(0, value * 3.5));
      if (now - lastShift > 35) {
        lastShift = now;
        const next = targetRef.current.slice(1);
        next.push(boosted);
        targetRef.current = next;
      }
    });

    const tick = () => {
      const target = targetRef.current;
      setBars((prev) => {
        const out = new Array(BAR_COUNT);
        for (let i = 0; i < BAR_COUNT; i++) {
          const t = target[i] ?? 0;
          out[i] = prev[i] + (t - prev[i]) * 0.35;
        }
        return out;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  useEffect(() => {
    if (state !== 'Recording') {
      targetRef.current = Array(BAR_COUNT).fill(0);
    }
  }, [state]);

  return bars;
}

function useElapsed(active: boolean): string {
  const [now, setNow] = useState(0);
  const startRef = useRef(0);
  useEffect(() => {
    if (active) {
      startRef.current = Date.now();
      const id = setInterval(() => setNow(Date.now() - startRef.current), 200);
      return () => clearInterval(id);
    }
    setNow(0);
    return undefined;
  }, [active]);
  const seconds = Math.floor(now / 1000);
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function FlowBar() {
  const [state, setState] = useState<AppState>('Idle');
  const [language, setLanguage] = useState<string>('en');
  const [hovered, setHovered] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const bars = useAmplitudeBars(state);
  const elapsed = useElapsed(state === 'Recording');

  useEffect(() => {
    window.voiceFlow?.onState((next: string) => setState(next as AppState));
    window.voiceFlow?.onLanguageChange((lang: string) => setLanguage(lang));
    window.voiceFlow?.onNotice((n) => {
      setNotice(n.message);
      setTimeout(() => setNotice(null), 2400);
    });
    void window.voiceFlow?.getSettings().then((s) => {
      if (s?.language) setLanguage(String(s.language));
    });
  }, []);

  useEffect(() => {
    if (state === 'Done') {
      setShowCopy(true);
      const id = setTimeout(() => {
        setShowCopy(false);
        setCopied(false);
      }, 8000);
      return () => clearTimeout(id);
    }
    if (state === 'Idle') {
      setShowCopy(false);
      setCopied(false);
    }
    return undefined;
  }, [state]);

  const isActive = state !== 'Idle';
  const accent = useMemo(() => {
    if (state === 'Recording') return '#ff5470';
    if (state === 'Transcribing' || state === 'FinalizingAudio') return '#7aa8ff';
    if (state === 'Delivering' || state === 'Done') return '#5fe3a9';
    if (state === 'Failed') return '#f5a623';
    return '#9aa3b2';
  }, [state]);

  const stateLabel = useMemo(() => {
    if (state === 'Recording') return elapsed;
    if (state === 'FinalizingAudio') return 'Finishing';
    if (state === 'Transcribing') return 'Transcribing';
    if (state === 'Delivering') return 'Pasting';
    if (state === 'Done') return 'Done';
    if (state === 'Failed') return 'Error';
    return 'WisprVibe';
  }, [state, elapsed]);

  const onCopy = async () => {
    const t = await window.voiceFlow?.copyLastTranscript();
    if (t !== undefined) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    }
  };

  const onCycleLang = async () => {
    const next = await window.voiceFlow?.cycleLanguage();
    if (next) setLanguage(next);
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0 12px 14px',
        boxSizing: 'border-box',
        WebkitAppRegion: 'no-drag'
      } as React.CSSProperties}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 48,
          padding: '0 16px',
          minWidth: isActive || hovered ? 320 : 96,
          borderRadius: 999,
          background: 'rgba(15, 16, 22, 0.78)',
          backdropFilter: 'blur(22px) saturate(160%)',
          WebkitBackdropFilter: 'blur(22px) saturate(160%)',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 18px 50px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.03) inset',
          color: '#fff',
          transition: 'min-width 220ms cubic-bezier(.2,.7,.2,1), background 200ms',
          position: 'relative'
        }}
      >
        <div style={{
          position: 'relative',
          width: 22,
          height: 22,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: accent,
            opacity: state === 'Recording' ? 0.18 : 0,
            transform: `scale(${state === 'Recording' ? 1.6 : 1})`,
            transition: 'transform 240ms ease, opacity 200ms'
          }} />
          <MicIcon active={isActive} color={accent} />
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          height: 28,
          flex: 1,
          minWidth: 0
        }}>
          {bars.map((amp, i) => {
            const minH = state === 'Recording' ? 3 : 2;
            const maxH = 26;
            const h = state === 'Recording' ? Math.max(minH, amp * maxH) : minH;
            return (
              <div
                key={i}
                style={{
                  width: 3,
                  height: h,
                  borderRadius: 2,
                  background: state === 'Recording'
                    ? `rgba(255,255,255,${0.55 + amp * 0.45})`
                    : 'rgba(255,255,255,0.18)',
                  transition: 'height 80ms linear, background 200ms'
                }}
              />
            );
          })}
        </div>

        <div style={{
          fontSize: 12,
          color: 'rgba(255,255,255,0.78)',
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: 0.3,
          minWidth: 56,
          textAlign: 'right'
        }}>
          {stateLabel}
        </div>

        {(hovered || isActive) && (
          <button
            onClick={onCycleLang}
            title="Switch language"
            style={pillButton}
          >
            {language.toUpperCase()}
          </button>
        )}

        {state === 'Recording' && (
          <button
            onClick={() => window.voiceFlow?.cancelDictation()}
            title="Cancel"
            style={{ ...pillButton, color: '#ff5470' }}
          >
            <CancelIcon />
          </button>
        )}
      </div>

      {showCopy && (
        <button
          onClick={onCopy}
          style={{
            position: 'absolute',
            right: 14,
            bottom: 16,
            height: 36,
            padding: '0 12px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(15, 16, 22, 0.78)',
            backdropFilter: 'blur(20px)',
            color: copied ? '#5fe3a9' : '#fff',
            fontSize: 12,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <CopyIcon />
          {copied ? 'Copied' : 'Copy'}
        </button>
      )}

      {notice && (
        <div style={{
          position: 'absolute',
          left: '50%',
          top: 6,
          transform: 'translateX(-50%)',
          background: 'rgba(15,16,22,0.92)',
          padding: '6px 12px',
          borderRadius: 999,
          fontSize: 12,
          border: '1px solid rgba(255,255,255,0.1)'
        }}>{notice}</div>
      )}
    </div>
  );
}

const pillButton: React.CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 999,
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.06)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.4,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 4
};

function MicIcon({ active, color }: { active: boolean; color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
      <rect x="9" y="2.5" width="6" height="11" rx="3" stroke={active ? color : 'rgba(255,255,255,0.78)'} strokeWidth="1.6" />
      <path d="M5 11a7 7 0 0 0 14 0" stroke={active ? color : 'rgba(255,255,255,0.78)'} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 18v3" stroke={active ? color : 'rgba(255,255,255,0.78)'} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CancelIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
      <rect x="8" y="8" width="11" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5 16V5a2 2 0 0 1 2-2h9" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

createRoot(document.getElementById('root')!).render(<FlowBar />);
