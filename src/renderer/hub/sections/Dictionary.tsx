import React, { useEffect, useMemo, useState } from 'react';
import { buttonGhost, buttonPrimary, card, colors, input, sectionSubtitle, sectionTitle } from '../theme';

interface DictEntry { id: string; word: string; starred: boolean; uses: number; createdAt: number }
interface ReplacementEntry { id: string; from: string; to: string; caseSensitive: boolean }

export function DictionarySection() {
  const [entries, setEntries] = useState<DictEntry[]>([]);
  const [replacements, setReplacements] = useState<ReplacementEntry[]>([]);
  const [newWord, setNewWord] = useState('');
  const [newFrom, setNewFrom] = useState('');
  const [newTo, setNewTo] = useState('');
  const [query, setQuery] = useState('');

  const load = async () => {
    const [d, r] = await Promise.all([
      window.voiceFlow?.getDictionary(),
      window.voiceFlow?.getReplacements()
    ]);
    if (d) setEntries(d as DictEntry[]);
    if (r) setReplacements(r as ReplacementEntry[]);
  };
  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    let list = [...entries];
    if (q) list = list.filter((e) => e.word.toLowerCase().includes(q));
    list.sort((a, b) => Number(b.starred) - Number(a.starred) || b.uses - a.uses || a.word.localeCompare(b.word));
    return list;
  }, [entries, query]);

  const addWord = async () => {
    const w = newWord.trim();
    if (!w) return;
    await window.voiceFlow?.addDictionary(w);
    setNewWord('');
    void load();
  };

  const toggleStar = async (e: DictEntry) => {
    await window.voiceFlow?.updateDictionary(e.id, { starred: !e.starred });
    void load();
  };

  const removeEntry = async (id: string) => {
    await window.voiceFlow?.deleteDictionary(id);
    void load();
  };

  const addReplacement = async () => {
    const f = newFrom.trim();
    const t = newTo.trim();
    if (!f) return;
    const next: ReplacementEntry[] = [
      ...replacements,
      { id: crypto.randomUUID(), from: f, to: t, caseSensitive: false }
    ];
    await window.voiceFlow?.saveReplacements(next);
    setNewFrom(''); setNewTo('');
    setReplacements(next);
  };

  const removeReplacement = async (id: string) => {
    const next = replacements.filter((x) => x.id !== id);
    await window.voiceFlow?.saveReplacements(next);
    setReplacements(next);
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <h1 style={sectionTitle}>Dictionary</h1>
      <p style={sectionSubtitle}>Teach WisprVibe your vocabulary. Starred words are prioritized during transcription.</p>

      <div style={{ ...card, marginBottom: 24 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addWord()}
            placeholder="Add a word, name, or technical term"
            style={input}
          />
          <button onClick={addWord} style={buttonPrimary}>Add</button>
        </div>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dictionary..."
          style={{ ...input, marginBottom: 12 }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflow: 'auto' }}>
          {filtered.length === 0 && (
            <div style={{ color: colors.textMuted, fontSize: 13, padding: 16, textAlign: 'center' }}>
              {entries.length === 0 ? 'No words yet. Add one above.' : 'No matches.'}
            </div>
          )}
          {filtered.map((e) => (
            <div
              key={e.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 8px',
                borderBottom: `1px solid ${colors.border}`
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button onClick={() => toggleStar(e)} style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'inline-flex',
                  color: e.starred ? colors.warn : colors.textFaint
                }}>
                  <Star filled={e.starred} />
                </button>
                <div style={{ fontSize: 14 }}>{e.word}</div>
                {e.uses > 0 && <span style={{ fontSize: 11, color: colors.textFaint }}>{e.uses} use{e.uses === 1 ? '' : 's'}</span>}
              </div>
              <button onClick={() => removeEntry(e.id)} style={{ ...buttonGhost, height: 30, fontSize: 12 }}>Remove</button>
            </div>
          ))}
        </div>
      </div>

      <h2 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 6px' }}>Replacements</h2>
      <p style={{ ...sectionSubtitle, marginBottom: 14 }}>Auto-fix persistent misspellings after transcription. Case-insensitive whole-word match.</p>

      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 14 }}>
          <input value={newFrom} onChange={(e) => setNewFrom(e.target.value)} placeholder="Replace this..." style={input} />
          <input value={newTo} onChange={(e) => setNewTo(e.target.value)} placeholder="...with this" style={input} />
          <button onClick={addReplacement} style={buttonPrimary}>Add</button>
        </div>
        {replacements.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, padding: 12, textAlign: 'center' }}>No replacements yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {replacements.map((r) => (
              <div key={r.id} style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr auto',
                gap: 8,
                padding: '8px 0',
                alignItems: 'center',
                borderBottom: `1px solid ${colors.border}`
              }}>
                <div style={{ fontSize: 13 }}>{r.from}</div>
                <div style={{ fontSize: 13, color: colors.textMuted }}>→ {r.to}</div>
                <button onClick={() => removeReplacement(r.id)} style={{ ...buttonGhost, height: 30, fontSize: 12 }}>Remove</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Star({ filled }: { filled: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M12 2.5l3 6.6 7.2.7-5.5 4.9 1.7 7.1L12 18l-6.4 3.8 1.7-7.1L1.8 9.8 9 9.1z" />
    </svg>
  );
}
