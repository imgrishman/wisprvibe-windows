import React, { useEffect, useState } from 'react';
import { buttonGhost, buttonPrimary, card, colors, input, sectionSubtitle, sectionTitle } from '../theme';

interface SnippetEntry { id: string; trigger: string; expansion: string; uses: number; createdAt: number }

export function SnippetsSection() {
  const [items, setItems] = useState<SnippetEntry[]>([]);
  const [trigger, setTrigger] = useState('');
  const [expansion, setExpansion] = useState('');

  const load = async () => {
    const s = await window.voiceFlow?.getSnippets();
    if (s) setItems(s as SnippetEntry[]);
  };
  useEffect(() => { void load(); }, []);

  const add = async () => {
    const t = trigger.trim();
    const e = expansion.trim();
    if (!t || !e) return;
    const next = [...items, { id: crypto.randomUUID(), trigger: t, expansion: e, uses: 0, createdAt: Date.now() }];
    await window.voiceFlow?.saveSnippets(next);
    setItems(next);
    setTrigger(''); setExpansion('');
  };

  const remove = async (id: string) => {
    const next = items.filter((s) => s.id !== id);
    await window.voiceFlow?.saveSnippets(next);
    setItems(next);
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <h1 style={sectionTitle}>Snippets</h1>
      <p style={sectionSubtitle}>Voice shortcuts for things you say often. Speak the trigger and WisprVibe expands it inline.</p>

      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: 12, marginBottom: 12 }}>
          <input value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder="my email" style={input} />
          <textarea
            value={expansion}
            onChange={(e) => setExpansion(e.target.value)}
            placeholder="grish@example.com"
            rows={3}
            style={{ ...input, height: 'auto', padding: 10, resize: 'vertical' }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={add} style={buttonPrimary}>Add snippet</button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.length === 0 && (
          <div style={{ ...card, color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 32 }}>
            No snippets yet. Try one like "my address" → your full address.
          </div>
        )}
        {items.map((s) => (
          <div key={s.id} style={{ ...card, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{
                fontFamily: '"SF Mono", ui-monospace, monospace',
                background: 'rgba(122,168,255,0.12)',
                color: colors.accent,
                padding: '3px 8px',
                borderRadius: 6,
                fontSize: 12
              }}>{s.trigger}</div>
              <button onClick={() => remove(s.id)} style={{ ...buttonGhost, height: 30, fontSize: 12 }}>Remove</button>
            </div>
            <div style={{ fontSize: 13, color: colors.textMuted, whiteSpace: 'pre-wrap' }}>{s.expansion}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
