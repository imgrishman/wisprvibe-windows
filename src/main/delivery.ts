import { clipboard } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DeliverySegment } from './postprocess';

const execFileAsync = promisify(execFile);

export interface DeliveryOptions {
  pasteEnabled: boolean;
  preserveClipboard: boolean;
  pressEnterAfter?: boolean;
  segments?: DeliverySegment[];
}

async function pasteClipboard(): Promise<void> {
  await new Promise((r) => setTimeout(r, 8));
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("^v")'
    ],
    { windowsHide: true }
  ).catch(() => undefined);
}

async function typeKeystrokes(text: string): Promise<void> {
  if (!text) return;
  const escaped = text
    .replace(/[+^%~()[\]{}]/g, '{$&}')
    .replace(/'/g, "''");
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${escaped}')`
    ],
    { windowsHide: true }
  ).catch(() => undefined);
}

async function pressEnter(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")'
    ],
    { windowsHide: true }
  ).catch(() => undefined);
}

export async function deliverText(text: string, opts: DeliveryOptions): Promise<void> {
  if (!text || text.length === 0) return;

  const segments = opts.segments?.length
    ? opts.segments
    : [{ type: 'text' as const, value: text }];

  const previous = opts.preserveClipboard ? clipboard.readText() : null;

  if (!opts.pasteEnabled) {
    clipboard.writeText(text);
    if (previous !== null) {
      setTimeout(() => clipboard.writeText(previous), 350);
    }
    return;
  }

  for (const segment of segments) {
    if (segment.type === 'text') {
      if (!segment.value) continue;
      clipboard.writeText(segment.value);
      await pasteClipboard();
    } else if (segment.type === 'file_mention') {
      await typeKeystrokes(`@${segment.value}`);
      await pressEnter();
    }
  }

  if (opts.pressEnterAfter) {
    await pressEnter();
  }

  if (previous !== null) {
    setTimeout(() => clipboard.writeText(previous), 350);
  }
}
