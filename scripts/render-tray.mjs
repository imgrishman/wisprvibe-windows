import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * macOS menu bar: 18×18 logical (36×36 @2x). Pure black on transparent so
 * setTemplateImage + system tint matches native extras. A single 88px asset
 * was too large and full-color PNGs never match the menu bar.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const repo = resolve(__dirname, '..');
const out1x = resolve(repo, 'resources/tray.png');
const out2x = resolve(repo, 'resources/tray@2x.png');

const SIZES = [
  { path: out1x, px: 18 },
  { path: out2x, px: 36 }
];

function svgForSize(px) {
  const scale = (px / 88) * 0.095;
  const sw = 52;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}">
  <rect width="100%" height="100%" fill="transparent"/>
  <g transform="translate(${px / 2}, ${px / 2}) scale(${scale}) translate(-530, -510)">
    <path
      d="M180 540 C 280 320, 380 320, 460 510 C 540 700, 620 700, 700 510 C 760 360, 830 360, 880 480"
      fill="none"
      stroke="#000000"
      stroke-width="${sw}"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </g>
</svg>`;
}

const browser = await chromium.launch();
try {
  for (const { path, px } of SIZES) {
    const ctx = await browser.newContext({
      viewport: { width: px, height: px },
      deviceScaleFactor: 1
    });
    const page = await ctx.newPage();
    const svg = svgForSize(px);
    await page.setContent(
      `<!doctype html><html><body style="margin:0;padding:0;background:transparent">${svg}</body></html>`,
      { waitUntil: 'load' }
    );
    const buf = await page.screenshot({
      omitBackground: true,
      type: 'png',
      clip: { x: 0, y: 0, width: px, height: px }
    });
    writeFileSync(path, buf);
    console.log(`wrote ${path} (${px}×${px})`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
