import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repo = resolve(__dirname, '..');
const svgPath = resolve(repo, 'resources/dmg-background.svg');
const out1x = resolve(repo, 'resources/dmg-background.png');
const out2x = resolve(repo, 'resources/dmg-background@2x.png');

mkdirSync(dirname(out1x), { recursive: true });
const svg = readFileSync(svgPath, 'utf8');

const browser = await chromium.launch();
try {
  for (const { path, scale, w, h } of [
    { path: out1x, scale: 1, w: 540, h: 380 },
    { path: out2x, scale: 2, w: 1080, h: 760 }
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: 1
    });
    const page = await ctx.newPage();
    const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent">${svg.replace(
      /<svg([^>]*?)width="\d+"\s+height="\d+"/,
      `<svg$1 width="${w}" height="${h}"`
    )}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    const buf = await page.screenshot({ omitBackground: false, type: 'png', clip: { x: 0, y: 0, width: w, height: h } });
    writeFileSync(path, buf);
    await ctx.close();
    console.log(`wrote ${path} (${w}x${h})`);
  }
} finally {
  await browser.close();
}
