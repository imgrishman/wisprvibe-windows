import { resolve, sep } from 'node:path';

const MODEL_NAME_RE = /^ggml-[a-z0-9._-]+\.bin$/i;

export function validateModelName(modelName: string): string {
  const name = modelName.trim();
  if (!MODEL_NAME_RE.test(name)) {
    throw new Error(`Invalid model name: ${modelName}`);
  }
  return name;
}

export function resolveInsideDir(dir: string, relativePath: string): string {
  const base = resolve(dir);
  const full = resolve(base, relativePath);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error(`Path escapes allowed directory: ${relativePath}`);
  }
  return full;
}

export function assertPathInsideDir(filePath: string, dir: string): string {
  const base = resolve(dir);
  const full = resolve(filePath);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error(`Path is outside allowed directory: ${filePath}`);
  }
  return full;
}
