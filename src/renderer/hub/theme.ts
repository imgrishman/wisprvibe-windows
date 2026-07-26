import type { CSSProperties } from 'react';

export const colors = {
  bg: '#0a0b0f',
  bgPanel: '#101218',
  bgPanelHover: '#161924',
  bgInput: '#0d0f15',
  border: 'rgba(255,255,255,0.06)',
  borderStrong: 'rgba(255,255,255,0.12)',
  text: '#e6e8ee',
  textMuted: '#8a91a3',
  textFaint: '#5a6175',
  accent: '#7aa8ff',
  accentSoft: 'rgba(122,168,255,0.14)',
  good: '#5fe3a9',
  warn: '#f5a623',
  bad: '#ff5470'
};

export const card: CSSProperties = {
  background: colors.bgPanel,
  border: `1px solid ${colors.border}`,
  borderRadius: 14,
  padding: 18
};

export const buttonPrimary: CSSProperties = {
  height: 36,
  padding: '0 14px',
  borderRadius: 10,
  background: colors.accent,
  border: '1px solid transparent',
  color: '#0a0b0f',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer'
};

export const buttonGhost: CSSProperties = {
  height: 36,
  padding: '0 14px',
  borderRadius: 10,
  background: 'rgba(255,255,255,0.04)',
  border: `1px solid ${colors.border}`,
  color: colors.text,
  fontSize: 13,
  cursor: 'pointer'
};

export const buttonDanger: CSSProperties = {
  ...buttonGhost,
  color: colors.bad
};

export const input: CSSProperties = {
  height: 36,
  padding: '0 12px',
  borderRadius: 10,
  background: colors.bgInput,
  border: `1px solid ${colors.border}`,
  color: colors.text,
  fontSize: 13,
  width: '100%',
  outline: 'none'
};

export const label: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
  color: colors.textFaint,
  marginBottom: 8,
  display: 'block'
};

export const sectionTitle: CSSProperties = {
  fontSize: 26,
  fontWeight: 700,
  letterSpacing: -0.4,
  margin: 0,
  marginBottom: 4
};

export const sectionSubtitle: CSSProperties = {
  fontSize: 14,
  color: colors.textMuted,
  margin: 0,
  marginBottom: 24
};
