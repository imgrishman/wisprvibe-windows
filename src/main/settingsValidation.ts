import type { VoiceFlowSettings } from './store';

const HUB_SECTIONS = new Set(['home', 'history', 'dictionary', 'snippets', 'styles', 'insights', 'settings']);

export function validateHubSection(section: string): string {
  const s = section.trim().toLowerCase();
  if (!HUB_SECTIONS.has(s)) return 'home';
  return s;
}

export function mergeValidatedSettings(
  prev: VoiceFlowSettings,
  patch: Record<string, unknown>
): VoiceFlowSettings {
  const merged = { ...prev } as VoiceFlowSettings & Record<string, unknown>;

  const boolKeys = [
    'pasteEnabled',
    'preserveClipboard',
    'saveHistory',
    'launchAtLogin',
    'pushToTalk',
    'smartFormatting',
    'pressEnterCommand',
    'flowBarVisible',
    'privacyMode',
    'keepModelLoaded',
    'cursorFileTagging'
  ] as const;

  const numKeys = ['retentionCount', 'audioRetentionDays'] as const;
  const strKeys = ['hotkey', 'language', 'modelName', 'cleanupLevel'] as const;

  for (const key of boolKeys) {
    if (typeof patch[key] === 'boolean') merged[key] = patch[key];
  }
  for (const key of numKeys) {
    if (typeof patch[key] === 'number' && Number.isFinite(patch[key])) {
      merged[key] = Math.max(0, Math.floor(patch[key] as number));
    }
  }
  for (const key of strKeys) {
    if (typeof patch[key] === 'string') {
      if (key === 'cleanupLevel') {
        const level = (patch[key] as string).trim();
        if (level === 'none' || level === 'light' || level === 'medium' || level === 'high') {
          merged.cleanupLevel = level;
        }
      } else {
        merged[key] = (patch[key] as string).trim();
      }
    }
  }
  if (Array.isArray(patch.languages)) {
    merged.languages = patch.languages.filter((v): v is string => typeof v === 'string');
  }

  if (!merged.languages || merged.languages.length === 0) {
    merged.languages = [merged.language];
  }

  return merged;
}
