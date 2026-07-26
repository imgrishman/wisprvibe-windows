import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CURSOR_PROCESSES = new Set(['cursor', 'cursor.exe']);

let cachedProcess = '';
let cachedAt = 0;
const CACHE_MS = 400;

export async function getFrontmostBundleId(): Promise<string> {
  const now = Date.now();
  if (cachedProcess && now - cachedAt < CACHE_MS) return cachedProcess;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | Sort-Object -Property LastInputTime -Descending | Select-Object -First 1 -ExpandProperty ProcessName)'
      ],
      { windowsHide: true }
    );
    cachedProcess = stdout.trim().toLowerCase();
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
