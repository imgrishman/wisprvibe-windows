import { clipboard } from 'electron';
import { log } from './logger';
import type { DeliverySegment } from './postprocess';
import { sendEnterKey, sendPasteShortcut, sendTextKeystrokes } from './winAutomation';

export interface DeliveryOptions {
  pasteEnabled: boolean;
  preserveClipboard: boolean;
  pressEnterAfter?: boolean;
  segments?: DeliverySegment[];
}

async function pasteClipboard(): Promise<void> {
  // Give the clipboard write a beat to settle before Ctrl+V lands.
  await new Promise((r) => setTimeout(r, 8));
  await sendPasteShortcut().catch((err) => log(`delivery_paste_failed:${String(err)}`));
}

async function typeKeystrokes(text: string): Promise<void> {
  if (!text) return;
  await sendTextKeystrokes(text).catch((err) => log(`delivery_type_failed:${String(err)}`));
}

async function pressEnter(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
  await sendEnterKey().catch((err) => log(`delivery_enter_failed:${String(err)}`));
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
