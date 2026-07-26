#!/usr/bin/env node
// Download official whisper.cpp Windows BLAS binaries into resources/whisper/
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const VERSION = 'v1.9.1';
const URL = `https://github.com/ggml-org/whisper.cpp/releases/download/${VERSION}/whisper-blas-bin-x64.zip`;
const root = resolve('.');
const target = resolve(root, 'resources/whisper');
const tmpZip = resolve(root, '.tmp-whisper-win.zip');
const tmpDir = resolve(root, '.tmp-whisper-win');

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  await pipeline(res.body, createWriteStream(dest));
}

console.log('Downloading', URL);
await download(URL, tmpZip);

if (existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });
execFileSync('unzip', ['-q', tmpZip, '-d', tmpDir]);

const releaseDir = join(tmpDir, 'Release');
if (!existsSync(join(releaseDir, 'whisper-cli.exe'))) {
  throw new Error('whisper-cli.exe not found in release zip');
}

if (existsSync(target)) rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

for (const f of readdirSync(releaseDir)) {
  const lower = f.toLowerCase();
  if (lower === 'whisper-cli.exe' || lower === 'whisper-server.exe' || lower.endsWith('.dll')) {
    copyFileSync(join(releaseDir, f), join(target, f));
  }
}

rmSync(tmpZip, { force: true });
rmSync(tmpDir, { recursive: true, force: true });
console.log('Whisper Windows binaries ready in', target);
