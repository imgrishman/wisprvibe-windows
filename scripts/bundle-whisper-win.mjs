// Bundles whisper-cli.exe + whisper-server.exe + DLLs into resources/whisper/
// for a self-contained Windows WisprVibe build.
//
//   cmake -B build -DWHISPER_BUILD_SERVER=ON
//   cmake --build build --config Release
//   node scripts/bundle-whisper-win.mjs --prefix build/bin/Release

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve('.');
const target = resolve(root, 'resources/whisper');
const targetLib = resolve(target, 'lib');
const targetBackends = resolve(target, 'backends');

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

function findPrefix() {
  const fromArg = argValue('--prefix');
  if (fromArg) return resolve(fromArg);

  const candidates = [
    'C:\\ProgramData\\chocolatey\\lib\\whisper-cpp\\tools',
    'C:\\tools\\whisper-cpp',
    join(process.env.ProgramFiles ?? 'C:\\Program Files', 'whisper-cpp'),
    resolve('build/bin/Release'),
    resolve('whisper.cpp/build/bin/Release')
  ];

  for (const c of candidates) {
    if (existsSync(join(c, 'whisper-cli.exe'))) return c;
  }
  return null;
}

const prefix = findPrefix();
if (!prefix) {
  console.error('whisper-cli.exe not found. Pass --prefix <dir> with whisper Release binaries.');
  process.exit(1);
}

const cliSrc = join(prefix, 'whisper-cli.exe');
const serverSrc = join(prefix, 'whisper-server.exe');

if (!existsSync(serverSrc)) {
  console.error(`whisper-server.exe not found in ${prefix}`);
  console.error('Build whisper.cpp with -DWHISPER_BUILD_SERVER=ON');
  process.exit(1);
}

console.log('Bundling Windows whisper into', target);

if (existsSync(target)) rmSync(target, { recursive: true, force: true });
mkdirSync(targetLib, { recursive: true });
mkdirSync(targetBackends, { recursive: true });

function cp(src, dest) {
  copyFileSync(src, dest);
}

cp(cliSrc, join(target, 'whisper-cli.exe'));
cp(serverSrc, join(target, 'whisper-server.exe'));

for (const f of readdirSync(prefix)) {
  if (!f.toLowerCase().endsWith('.dll')) continue;
  cp(join(prefix, f), join(targetLib, f));
}

const backendDirs = [
  join(prefix, 'ggml-backend'),
  join(prefix, 'backends'),
  join(prefix, '..', 'ggml', 'src', 'Release')
].filter((d) => existsSync(d));

for (const dir of backendDirs) {
  for (const f of readdirSync(dir)) {
    if (!f.toLowerCase().endsWith('.dll')) continue;
    cp(join(dir, f), join(targetBackends, f));
  }
}

console.log('Windows whisper bundle complete.');
