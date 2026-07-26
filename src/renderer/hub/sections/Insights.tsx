import React, { useEffect, useMemo, useState } from 'react';
import { card, colors, sectionSubtitle, sectionTitle } from '../theme';

interface HistoryRow { id: string; text: string; ts: number; durationMs: number }

export function InsightsSection() {
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [stats, setStats] = useState({ totalWords: 0, totalSessions: 0, lastDictationAt: 0 });

  useEffect(() => {
    void Promise.all([
      window.voiceFlow?.getHistory(),
      window.voiceFlow?.getStats()
    ]).then(([h, s]) => {
      if (h) setHistory(h as HistoryRow[]);
      if (s) setStats(s);
    });
  }, []);

  const wpm = useMemo(() => {
    if (history.length === 0) return 0;
    const totalMs = history.reduce((acc, r) => acc + r.durationMs, 0);
    const totalWords = history.reduce((acc, r) => acc + (r.text?.split(/\s+/).filter(Boolean).length ?? 0), 0);
    if (totalMs === 0) return 0;
    return Math.round((totalWords / (totalMs / 1000)) * 60);
  }, [history]);

  const heatmap = useMemo(() => buildHeatmap(history), [history]);

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <h1 style={sectionTitle}>Insights</h1>
      <p style={sectionSubtitle}>How you've used WisprVibe.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
        <Tile label="Total words" value={stats.totalWords.toLocaleString()} />
        <Tile label="Words per minute" value={wpm.toString()} />
        <Tile label="Sessions" value={stats.totalSessions.toLocaleString()} />
      </div>

      <div style={card}>
        <div style={{ fontSize: 13, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>Activity (last 12 weeks)</div>
        <Heatmap weeks={heatmap} />
      </div>

      <div style={{ ...card, marginTop: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Coming soon</div>
        <div style={{ fontSize: 13, color: colors.textMuted }}>
          Communication archetype, most-corrected words, and per-app breakdown will arrive once WisprVibe has a local LLM enabled.
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 11, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>{value}</div>
    </div>
  );
}

function buildHeatmap(history: HistoryRow[]): { count: number; date: number }[][] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weeks: { count: number; date: number }[][] = [];
  for (let w = 11; w >= 0; w--) {
    const week: { count: number; date: number }[] = [];
    for (let d = 0; d < 7; d++) {
      const day = new Date(today);
      day.setDate(today.getDate() - (w * 7 + (6 - d)));
      const start = day.getTime();
      const end = start + 24 * 60 * 60 * 1000;
      const count = history.filter((r) => r.ts >= start && r.ts < end).length;
      week.push({ count, date: start });
    }
    weeks.push(week);
  }
  return weeks;
}

function Heatmap({ weeks }: { weeks: { count: number; date: number }[][] }) {
  const max = Math.max(1, ...weeks.flat().map((d) => d.count));
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {weeks.map((week, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {week.map((day, j) => {
            const intensity = day.count === 0 ? 0 : 0.2 + 0.8 * (day.count / max);
            return (
              <div
                key={j}
                title={`${new Date(day.date).toDateString()} — ${day.count} dictations`}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  background: day.count === 0 ? 'rgba(255,255,255,0.04)' : `rgba(122,168,255,${intensity})`
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
