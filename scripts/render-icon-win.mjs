#!/usr/bin/env node
// Build resources/icon.ico from WisprVibe.iconset (run after render-icon.mjs or when iconset exists).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconset = join(root, 'resources', 'WisprVibe.iconset');
const out = join(root, 'resources', 'icon.ico');

const layers = [
  'icon_16x16.png',
  'icon_32x32.png',
  'icon_128x128.png',
  'icon_256x256.png'
];

const paths = layers.map((name) => join(iconset, name));
for (const p of paths) {
  if (!existsSync(p)) {
    console.error(`Missing ${p}. Run: node scripts/render-icon.mjs`);
    process.exit(1);
  }
}

const ico = await pngToIco(paths);
writeFileSync(out, ico);
console.log(`wrote ${out} (${ico.length} bytes)`);
