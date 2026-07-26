import type { ReplacementEntry, SnippetEntry } from '../shared/types';
import { isCursorFrontmost } from './frontmostApp';

export interface PostProcessOptions {
  smartFormatting: boolean;
  pressEnterCommand: boolean;
  replacements: ReplacementEntry[];
  snippets: SnippetEntry[];
  cursorFileTagging?: boolean;
}

export interface PostProcessResult {
  text: string;
  pressEnter: boolean;
  segments: DeliverySegment[];
}

export type DeliverySegment =
  | { type: 'text'; value: string }
  | { type: 'file_mention'; value: string };

const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10
};

const CODE_EXT =
  'tsx?|jsx?|py|go|rs|json|md|yaml|yml|html|css|swift|kt|java|cpp|h|m|vue|svelte|toml|sh|zsh|tf|sql|rb|php|cs|ts|js';

const FILE_TOKEN_RE = new RegExp(`\\b([\\w./-]+\\.(?:${CODE_EXT}))\\b`, 'gi');
const SPOKEN_EXT_RE = /\b([a-zA-Z0-9_./-]+)\s+dot\s+([a-z0-9]{1,10})\b/gi;

function applyReplacements(text: string, replacements: ReplacementEntry[]): string {
  let out = text;
  for (const r of replacements) {
    if (!r.from) continue;
    const escaped = r.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = r.caseSensitive ? 'g' : 'gi';
    const re = new RegExp(`\\b${escaped}\\b`, flags);
    out = out.replace(re, r.to);
  }
  return out;
}

function applySnippets(text: string, snippets: SnippetEntry[]): string {
  let out = text;
  for (const s of snippets) {
    if (!s.trigger) continue;
    const escaped = s.trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    out = out.replace(re, s.expansion);
  }
  return out;
}

function normalizeSpokenFilenames(text: string): string {
  return text.replace(SPOKEN_EXT_RE, (_m, base: string, ext: string) => `${base}.${ext}`);
}

function applySmartFormatting(text: string): string {
  let out = text;

  out = out.replace(/\b(new line|newline)\b[\s,.]*/gi, '\n');
  out = out.replace(/\b(new paragraph|new para)\b[\s,.]*/gi, '\n\n');
  out = out.replace(/\b(period|full stop)\b/gi, '.');
  out = out.replace(/\b(comma)\b/gi, ',');
  out = out.replace(/\b(question mark)\b/gi, '?');
  out = out.replace(/\b(exclamation point|exclamation mark)\b/gi, '!');
  out = out.replace(/\b(open quote|quote)\b/gi, '"');
  out = out.replace(/\b(close quote|unquote)\b/gi, '"');

  const ordinalCount = Object.keys(ORDINAL_WORDS)
    .reduce((acc, w) => acc + (new RegExp(`\\b${w}\\b`, 'gi').test(out) ? 1 : 0), 0);
  if (ordinalCount >= 2) {
    for (const [word, num] of Object.entries(ORDINAL_WORDS)) {
      const re = new RegExp(`(^|[\\n.!?]\\s*)${word}[,]?\\s+`, 'gi');
      out = out.replace(re, (_m, prefix) => `${prefix}${num}. `);
    }
  }

  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out.trim();
}

function detectPressEnter(text: string, enabled: boolean): { text: string; pressEnter: boolean } {
  if (!enabled) return { text, pressEnter: false };
  const re = /[.,!?\s]*\bpress\s+enter\b[.,!?\s]*$/i;
  if (re.test(text)) {
    return { text: text.replace(re, '').trim(), pressEnter: true };
  }
  return { text, pressEnter: false };
}

export function buildDeliverySegments(text: string, enableFileMentions: boolean): DeliverySegment[] {
  if (!enableFileMentions || !text) {
    return [{ type: 'text', value: text }];
  }

  const segments: DeliverySegment[] = [];
  let lastIndex = 0;
  FILE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FILE_TOKEN_RE.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index);
    if (before) segments.push({ type: 'text', value: before });
    segments.push({ type: 'file_mention', value: match[1] });
    lastIndex = match.index + match[0].length;
  }
  const tail = text.slice(lastIndex);
  if (tail) segments.push({ type: 'text', value: tail });
  if (segments.length === 0) return [{ type: 'text', value: text }];
  return segments;
}

export async function postprocess(rawText: string, opts: PostProcessOptions): Promise<PostProcessResult> {
  let text = rawText;
  if (opts.smartFormatting) text = applySmartFormatting(text);
  text = normalizeSpokenFilenames(text);
  text = applyReplacements(text, opts.replacements);
  text = applySnippets(text, opts.snippets);
  const enterResult = detectPressEnter(text, opts.pressEnterCommand);

  const cursorTagging = Boolean(opts.cursorFileTagging) && await isCursorFrontmost();
  const segments = buildDeliverySegments(enterResult.text, cursorTagging);

  return { text: enterResult.text, pressEnter: enterResult.pressEnter, segments };
}

export function buildWhisperPrompt(starredWords: string[]): string {
  if (starredWords.length === 0) return '';
  return starredWords.slice(0, 50).join(', ');
}
