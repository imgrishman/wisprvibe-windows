import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const svgPath = join(repoRoot, 'resources', 'icon.svg');
const iconsetDir = join(repoRoot, 'resources', 'WisprVibe.iconset');
const icnsOut = join(repoRoot, 'resources', 'icon.icns');
const trayOut = join(repoRoot, 'resources', 'tray.png');

const svg = readFileSync(svgPath, 'utf8');

if (existsSync(iconsetDir)) rmSync(iconsetDir, { recursive: true, force: true });
mkdirSync(iconsetDir, { recursive: true });

const sizes = [
  { name: 'icon_16x16.png', size: 16 },
  { name: 'icon_16x16@2x.png', size: 32 },
  { name: 'icon_32x32.png', size: 32 },
  { name: 'icon_32x32@2x.png', size: 64 },
  { name: 'icon_128x128.png', size: 128 },
  { name: 'icon_128x128@2x.png', size: 256 },
  { name: 'icon_256x256.png', size: 256 },
  { name: 'icon_256x256@2x.png', size: 512 },
  { name: 'icon_512x512.png', size: 512 },
  { name: 'icon_512x512@2x.png', size: 1024 }
];

const browser = await chromium.launch();
try {
  for (const { name, size } of sizes) {
    const ctx = await browser.newContext({
      viewport: { width: size, height: size },
      deviceScaleFactor: 1
    });
    const page = await ctx.newPage();
    const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent">${svg.replace(
      /<svg([^>]*)>/,
      `<svg$1 style="width:${size}px;height:${size}px;display:block">`
    )}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    const buf = await page.screenshot({ omitBackground: true, type: 'png', clip: { x: 0, y: 0, width: size, height: size } });
    writeFileSync(join(iconsetDir, name), buf);
    await ctx.close();
    console.log(`rendered ${name} (${size}px)`);
  }

  // Tray PNG (template style: small, used at 32px logical)
  const trayCtx = await browser.newContext({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
  const trayPage = await trayCtx.newPage();
  const trayHtml = `<!doctype html><html><body style="margin:0;padding:0;background:transparent">${svg.replace(
    /<svg([^>]*)>/,
    `<svg$1 style="width:64px;height:64px;display:block">`
  )}</body></html>`;
  await trayPage.setContent(trayHtml, { waitUntil: 'load' });
  const trayBuf = await trayPage.screenshot({ omitBackground: true, type: 'png', clip: { x: 0, y: 0, width: 64, height: 64 } });
  writeFileSync(trayOut, trayBuf);
  await trayCtx.close();
  console.log(`wrote tray.png (64px)`);
} finally {
  await browser.close();
}

execSync(`/usr/bin/iconutil -c icns -o "${icnsOut}" "${iconsetDir}"`, { stdio: 'inherit' });
console.log(`wrote ${icnsOut}`);
