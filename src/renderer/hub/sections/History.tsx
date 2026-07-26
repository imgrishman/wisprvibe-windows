import React, { useEffect, useMemo, useState } from 'react';
import { buttonGhost, card, colors, input, sectionSubtitle, sectionTitle } from '../theme';

interface HistoryRow {
  id: string;
  text: string;
  ts: number;
  durationMs: number;
  language?: string;
  recoverable?: boolean;
}

export function HistorySection() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const load = async () => {
    const data = await window.voiceFlow?.getHistory();
    if (data) setRows(data as HistoryRow[]);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return rows.filter((r) => r.text.toLowerCase().includes(q));
  }, [rows, query]);

  const onCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
  };
  const onDelete = async (id: string) => {
    await window.voiceFlow?.deleteHistory(id);
    void load();
  };
  const onRetry = async (id: string) => {
    setBusy(id);
    try {
      await window.voiceFlow?.retryHistory(id);
      await load();
    } finally {
      setBusy(null);
    }
  };
  const onClear = async () => {
    if (!confirm('Clear all history?')) return;
    await window.voiceFlow?.clearHistory();
    void load();
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={sectionTitle}>History</h1>
          <p style={sectionSubtitle}>Your dictations are stored locally on this device.</p>
        </div>
        <button onClick={onClear} style={{ ...buttonGhost, color: colors.bad }}>Clear all</button>
      </div>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search transcripts..."
        style={{ ...input, marginBottom: 16 }}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {filtered.length === 0 && (
          <div style={{ ...card, color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 32 }}>
            {rows.length === 0 ? 'No dictations yet.' : 'No matches.'}
          </div>
        )}
        {filtered.map((r) => (
          <div key={r.id} style={{ ...card, padding: 16 }}>
            <div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', marginBottom: 10 }}>{r.text || <em style={{ color: colors.textFaint }}>(no transcript — recoverable)</em>}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 11, color: colors.textFaint, display: 'flex', gap: 12 }}>
                <span>{new Date(r.ts).toLocaleString()}</span>
                <span>{Math.round(r.durationMs / 100) / 10}s</span>
                {r.language && <span>{r.language}</span>}
                {r.recoverable && <span style={{ color: colors.warn }}>recoverable</span>}
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', position: 'relative' }}>
                <button onClick={() => onCopy(r.text)} style={iconBtn} title="Copy">
                  <Copy />
                </button>
                {r.recoverable && (
                  <button
                    onClick={() => onRetry(r.id)}
                    disabled={busy === r.id}
                    style={{ ...iconBtn, color: busy === r.id ? colors.textFaint : colors.accent }}
                    title="Retry transcription"
                  >
                    <Retry />
                  </button>
                )}
                <button
                  onClick={() => setOpenMenu(openMenu === r.id ? null : r.id)}
                  style={iconBtn}
                  title="More"
                >
                  <Dots />
                </button>
                {openMenu === r.id && (
                  <div style={{
                    position: 'absolute',
                    top: 32,
                    right: 0,
                    background: colors.bgPanel,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 10,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    minWidth: 140,
                    zIndex: 5,
                    boxShadow: '0 12px 32px rgba(0,0,0,0.4)'
                  }}>
                    <MenuItem label="Copy" onClick={() => { void onCopy(r.text); setOpenMenu(null); }} />
                    <MenuItem label="Delete" danger onClick={() => { void onDelete(r.id); setOpenMenu(null); }} />
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  width: 32,
  height: 32,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 8,
  border: `1px solid ${colors.border}`,
  background: 'transparent',
  color: colors.textMuted,
  cursor: 'pointer'
};

function MenuItem({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        textAlign: 'left',
        padding: '8px 10px',
        borderRadius: 6,
        background: 'transparent',
        border: 'none',
        color: danger ? colors.bad : colors.text,
        fontSize: 13,
        cursor: 'pointer'
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.05)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >{label}</button>
  );
}

function Copy() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
      <rect x="8" y="8" width="11" height="13" rx="2" />
      <path d="M5 16V5a2 2 0 0 1 2-2h9" />
    </svg>
  );
}
function Retry() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </svg>
  );
}
function Dots() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </svg>
  );
}
