import React, { useEffect, useState } from 'react';
import { card, colors, sectionSubtitle, sectionTitle } from '../theme';

const TONES: { id: string; label: string; description: string }[] = [
  { id: 'neutral', label: 'Neutral', description: 'No tone shaping. Output exactly as transcribed.' },
  { id: 'professional', label: 'Professional', description: 'Polished, formal, business-appropriate phrasing.' },
  { id: 'casual', label: 'Casual', description: 'Relaxed, conversational tone for personal messages.' },
  { id: 'genz', label: 'Gen Z', description: 'Energetic, contemporary, lightly slangy.' },
  { id: 'partner', label: 'Partner', description: 'Warm, affectionate, personal.' }
];

const LEVELS: { id: string; label: string; description: string }[] = [
  { id: 'none', label: 'None', description: 'Transcribe exactly what you said, including filler words.' },
  { id: 'light', label: 'Light', description: 'Clean up filler words and grammar.' },
  { id: 'medium', label: 'Medium', description: 'Edit for clarity and conciseness.' },
  { id: 'high', label: 'High', description: 'Rewrite for brevity and polish.' }
];

export function StylesSection() {
  const [defaultTone, setDefaultTone] = useState('neutral');
  const [cleanupLevel, setCleanupLevel] = useState('light');

  const load = async () => {
    const [s, settings] = await Promise.all([
      window.voiceFlow?.getStyles(),
      window.voiceFlow?.getSettings()
    ]);
    if (s) setDefaultTone(s.defaultTone || 'neutral');
    if (settings?.cleanupLevel) setCleanupLevel(String(settings.cleanupLevel));
  };
  useEffect(() => { void load(); }, []);

  const saveTone = async (tone: string) => {
    setDefaultTone(tone);
    await window.voiceFlow?.saveStyles({ defaultTone: tone, perCategory: {} });
  };

  const saveLevel = async (level: string) => {
    setCleanupLevel(level);
    await window.voiceFlow?.setSettings({ cleanupLevel: level });
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <h1 style={sectionTitle}>Styles</h1>
      <p style={sectionSubtitle}>
        Auto Cleanup polishes every dictation. Tone preset shapes how it reads.
        <span style={{ marginLeft: 6, color: colors.textFaint }}>(Tone presets require an LLM — coming in a later update.)</span>
      </p>

      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '8px 0 12px' }}>Auto Cleanup</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 28 }}>
        {LEVELS.map((l) => (
          <button
            key={l.id}
            onClick={() => saveLevel(l.id)}
            style={{
              ...card,
              textAlign: 'left',
              cursor: 'pointer',
              borderColor: cleanupLevel === l.id ? colors.accent : colors.border,
              background: cleanupLevel === l.id ? 'rgba(122,168,255,0.06)' : colors.bgPanel
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{l.label}</div>
              {cleanupLevel === l.id && <Check />}
            </div>
            <div style={{ fontSize: 12, color: colors.textMuted }}>{l.description}</div>
          </button>
        ))}
      </div>

      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '8px 0 12px' }}>Default tone</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {TONES.map((t) => (
          <button
            key={t.id}
            onClick={() => saveTone(t.id)}
            style={{
              ...card,
              padding: 14,
              cursor: 'pointer',
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderColor: defaultTone === t.id ? colors.accent : colors.border,
              background: defaultTone === t.id ? 'rgba(122,168,255,0.06)' : colors.bgPanel
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{t.label}</div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{t.description}</div>
            </div>
            {defaultTone === t.id && <Check />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Check() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}
