#!/usr/bin/env node
// Pre-flight checks before packaging the Windows installer.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const required = [
  'resources/icon.ico',
  'resources/tray.png',
  'resources/welcome/welcome.html',
  'resources/whisper/whisper-cli.exe',
  'resources/whisper/whisper-server.exe',
  'resources/whisper/whisper.dll',
  'dist/main/main/index.js',
  'dist/main/main/windows.js',
  'dist/preload/preload/preload.js',
  'dist/renderer/src/renderer/hub/hub.html',
  'dist/renderer/src/renderer/orb/orb.html',
  'dist/renderer/src/renderer/recorder.html'
];

let failed = false;
for (const rel of required) {
  const abs = join(root, rel);
  if (!existsSync(abs)) {
    console.error(`[missing] ${rel}`);
    failed = true;
  }
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const mainPath = join(root, pkg.main);
if (!existsSync(mainPath)) {
  console.error(`[missing] package.json main -> ${pkg.main}`);
  failed = true;
}

const hubHtml = readFileSync(join(root, 'dist/renderer/src/renderer/hub/hub.html'), 'utf8');
if (hubHtml.includes('src="/assets/')) {
  console.error('[bad] hub.html uses absolute /assets paths (vite base should be ./)');
  failed = true;
}

if (failed) {
  console.error('Build validation failed.');
  process.exit(1);
}

console.log('Build validation passed.');
