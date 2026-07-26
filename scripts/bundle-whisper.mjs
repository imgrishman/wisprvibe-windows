// Bundles whisper-cli + its dylibs + ggml backends into resources/whisper/
// so the packaged Voice Flow.app is fully self-contained — no Homebrew required.
//
// Run before electron-builder. Idempotent. Skips if already bundled and the
// source binary hasn't changed.

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const root = resolve('.');
const target = resolve(root, 'resources/whisper');
const targetLib = resolve(target, 'lib');
const targetBackends = resolve(target, 'backends');

// Source roots (Homebrew on Apple Silicon)
const BREW_PREFIX = '/opt/homebrew';
const SRC_BIN = `${BREW_PREFIX}/bin/whisper-cli`;
const SRC_SERVER = `${BREW_PREFIX}/bin/whisper-server`;
const SRC_LIB = `${BREW_PREFIX}/lib`;
const SRC_GGML_LIB = `${BREW_PREFIX}/opt/ggml/lib`;
const SRC_GGML_BACKENDS = (() => {
  // The backend .so files live under Cellar/ggml/<version>/libexec/
  const cellar = `${BREW_PREFIX}/Cellar/ggml`;
  if (!existsSync(cellar)) return null;
  const versions = readdirSync(cellar).filter((d) => statSync(join(cellar, d)).isDirectory());
  if (versions.length === 0) return null;
  versions.sort();
  return join(cellar, versions[versions.length - 1], 'libexec');
})();

if (!existsSync(SRC_BIN)) {
  console.error(`whisper-cli not found at ${SRC_BIN}.`);
  console.error('Install with: brew install whisper-cpp');
  process.exit(1);
}
if (!existsSync(SRC_SERVER)) {
  console.error(`whisper-server not found at ${SRC_SERVER}.`);
  process.exit(1);
}
if (!SRC_GGML_BACKENDS || !existsSync(SRC_GGML_BACKENDS)) {
  console.error('ggml backends directory not found under /opt/homebrew/Cellar/ggml/<ver>/libexec');
  process.exit(1);
}

console.log('Bundling whisper-cli + whisper-server into', target);

// Wipe old bundle for a clean state.
if (existsSync(target)) rmSync(target, { recursive: true, force: true });
mkdirSync(targetLib, { recursive: true });
mkdirSync(targetBackends, { recursive: true });

function cp(src, dest) {
  copyFileSync(src, dest);
}

// 1. Copy the binary.
const destBin = join(target, 'whisper-cli');
cp(SRC_BIN, destBin);
execFileSync('chmod', ['+x', destBin]);

const destServer = join(target, 'whisper-server');
cp(SRC_SERVER, destServer);
execFileSync('chmod', ['+x', destServer]);

// 2. Copy the three primary dylibs with their canonical names. We keep the
//    versioned ID names so the existing dependency entries can be remapped to
//    the same filenames inside our bundle.
const dylibs = [
  { src: join(SRC_LIB, 'libwhisper.1.dylib'), name: 'libwhisper.1.dylib' },
  { src: join(SRC_GGML_LIB, 'libggml.0.dylib'), name: 'libggml.0.dylib' },
  { src: join(SRC_GGML_LIB, 'libggml-base.0.dylib'), name: 'libggml-base.0.dylib' }
];

// Resolve symlinks to the real file when copying.
function resolveLink(p) {
  try {
    const real = execFileSync('readlink', ['-f', p]).toString().trim();
    return real || p;
  } catch {
    return p;
  }
}

for (const lib of dylibs) {
  const real = resolveLink(lib.src);
  cp(real, join(targetLib, lib.name));
  execFileSync('chmod', ['+w', join(targetLib, lib.name)]);
}

// 3. Copy GGML backends (.so files like libggml-cpu-*.so, libggml-metal.so)
const backendFiles = readdirSync(SRC_GGML_BACKENDS).filter((f) => f.endsWith('.so'));
for (const f of backendFiles) {
  const src = join(SRC_GGML_BACKENDS, f);
  const dest = join(targetBackends, f);
  cp(src, dest);
  execFileSync('chmod', ['+w', dest]);
}

// 4. Rewrite install names so the binary + dylibs find each other inside the
//    bundle via @loader_path. The runtime layout we ship is:
//      <whisper>/whisper-cli
//      <whisper>/lib/libwhisper.1.dylib
//      <whisper>/lib/libggml.0.dylib
//      <whisper>/lib/libggml-base.0.dylib
//      <whisper>/backends/libggml-*.so
function rewrite(file, edits) {
  for (const e of edits) {
    execFileSync('install_name_tool', e);
  }
  // Strip any pre-existing rpaths and add our own.
  try {
    const otool = execFileSync('otool', ['-l', file]).toString();
    const rpaths = [...otool.matchAll(/path (\S+) \(offset/g)].map((m) => m[1]);
    for (const rp of rpaths) {
      try {
        execFileSync('install_name_tool', ['-delete_rpath', rp, file]);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
  execFileSync('install_name_tool', ['-add_rpath', '@loader_path/lib', file]);
  execFileSync('install_name_tool', ['-add_rpath', '@loader_path', file]);
}

function rewriteLib(file, edits) {
  for (const e of edits) execFileSync('install_name_tool', e);
}

// Patch whisper-cli binary
rewrite(destBin, [
  ['-change', '@rpath/libwhisper.1.dylib', '@loader_path/lib/libwhisper.1.dylib', destBin],
  ['-change', `${SRC_GGML_LIB}/libggml.0.dylib`, '@loader_path/lib/libggml.0.dylib', destBin],
  ['-change', `${SRC_GGML_LIB}/libggml-base.0.dylib`, '@loader_path/lib/libggml-base.0.dylib', destBin]
]);

rewrite(destServer, [
  ['-change', '@rpath/libwhisper.1.dylib', '@loader_path/lib/libwhisper.1.dylib', destServer],
  ['-change', `${SRC_GGML_LIB}/libggml.0.dylib`, '@loader_path/lib/libggml.0.dylib', destServer],
  ['-change', `${SRC_GGML_LIB}/libggml-base.0.dylib`, '@loader_path/lib/libggml-base.0.dylib', destServer]
]);

// Patch each dylib's own ID and inter-dependencies.
const wPath = join(targetLib, 'libwhisper.1.dylib');
const gPath = join(targetLib, 'libggml.0.dylib');
const gbPath = join(targetLib, 'libggml-base.0.dylib');

rewriteLib(wPath, [
  ['-id', '@rpath/libwhisper.1.dylib', wPath],
  ['-change', `${SRC_GGML_LIB}/libggml.0.dylib`, '@loader_path/libggml.0.dylib', wPath],
  ['-change', `${SRC_GGML_LIB}/libggml-base.0.dylib`, '@loader_path/libggml-base.0.dylib', wPath]
]);

rewriteLib(gPath, [
  ['-id', '@rpath/libggml.0.dylib', gPath],
  ['-change', `${SRC_GGML_LIB}/libggml-base.0.dylib`, '@loader_path/libggml-base.0.dylib', gPath]
]);

rewriteLib(gbPath, [
  ['-id', '@rpath/libggml-base.0.dylib', gbPath]
]);

// Patch each backend .so for ggml-base dependency.
for (const f of backendFiles) {
  const so = join(targetBackends, f);
  try {
    rewriteLib(so, [
      ['-change', `${SRC_GGML_LIB}/libggml-base.0.dylib`, '@loader_path/../lib/libggml-base.0.dylib', so],
      ['-change', `${SRC_GGML_LIB}/libggml.0.dylib`, '@loader_path/../lib/libggml.0.dylib', so]
    ]);
  } catch (e) {
    // Backends may not depend on both — ignore mismatches.
    console.warn(`note: could not rewrite all deps on ${f}: ${e.message?.slice(0, 200)}`);
  }
}

// 5. Re-sign with ad-hoc so macOS accepts the rewritten binaries.
function adhocSign(file) {
  try {
    execFileSync('codesign', ['--force', '--sign', '-', file]);
  } catch (e) {
    console.warn(`codesign failed for ${basename(file)}: ${e.message}`);
  }
}

for (const f of [destBin, destServer, wPath, gPath, gbPath]) adhocSign(f);
for (const f of backendFiles) adhocSign(join(targetBackends, f));

// 6. Smoke test.
try {
  const runHelp = (bin) => {
    const result = spawnSync(bin, ['--help'], {
      env: { ...process.env, GGML_BACKEND_PATH: targetBackends },
      encoding: 'utf8'
    });
    return `${result.stdout ?? ''}${result.stderr ?? ''}`;
  };
  const cliOut = runHelp(destBin);
  if (!cliOut.includes('--language') && !cliOut.includes('usage:')) {
    console.error('Bundled whisper-cli ran but did not print expected help.');
    process.exit(1);
  }
  const serverOut = runHelp(destServer);
  if (!serverOut.includes('--port') && !serverOut.includes('usage:')) {
    console.error('Bundled whisper-server ran but did not print expected help.');
    process.exit(1);
  }
  console.log('Bundled whisper-cli + whisper-server verified.');
} catch (e) {
  console.error('Bundled whisper-cli smoke test failed:', e.message?.slice(0, 500));
  process.exit(1);
}

console.log('Done. Bundle layout:');
console.log('  ', destBin);
console.log('  ', destServer);
console.log('  ', `${targetLib}/*.dylib`);
console.log('  ', `${targetBackends}/*.so`);
