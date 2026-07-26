import { foregroundProcessName } from './winAutomation';

const CURSOR_PROCESSES = new Set(['cursor', 'cursor.exe']);

let cachedProcess = '';
let cachedAt = 0;
const CACHE_MS = 400;

/** Process name of the window the user is focused on (e.g. "cursor"). */
export async function getFrontmostBundleId(): Promise<string> {
  const now = Date.now();
  if (cachedProcess && now - cachedAt < CACHE_MS) return cachedProcess;
  try {
    cachedProcess = await foregroundProcessName();
    cachedAt = now;
    return cachedProcess;
  } catch {
    return '';
  }
}

export async function isCursorFrontmost(): Promise<boolean> {
  const name = await getFrontmostBundleId();
  if (!name) return false;
  return CURSOR_PROCESSES.has(name) || name.includes('cursor');
}
