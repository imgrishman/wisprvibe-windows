import { readFileSync, writeFileSync, existsSync } from 'node:fs';

function bumpPatch(version) {
  const parts = version.split('.');
  if (parts.length !== 3) return version;
  const [major, minor, patch] = parts;
  const nextPatch = Number.parseInt(patch, 10);
  if (Number.isNaN(nextPatch)) return version;
  return `${major}.${minor}.${nextPatch + 1}`;
}

function writeJson(path, obj) {
  writeFileSync(path, `${JSON.stringify(obj, null, 2)}\n`);
}

const packagePath = new URL('../package.json', import.meta.url);
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
const nextVersion = bumpPatch(pkg.version);
if (nextVersion === pkg.version) {
  console.error(`Unable to bump version from "${pkg.version}"`);
  process.exit(1);
}
pkg.version = nextVersion;
writeJson(packagePath, pkg);

const lockPath = new URL('../package-lock.json', import.meta.url);
if (existsSync(lockPath)) {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  if (lock.version) lock.version = nextVersion;
  if (lock.packages && lock.packages[''] && lock.packages[''].version) {
    lock.packages[''].version = nextVersion;
  }
  writeJson(lockPath, lock);
}

console.log(`Bumped version to ${nextVersion}`);
