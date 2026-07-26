import { app } from 'electron';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readSync, closeSync, statSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { get } from 'node:https';
import { ensureWhisperCli } from './whisperCli';
import { log } from './logger';
import { resolveInsideDir, validateModelName } from './pathSafety';

const MODEL_FILE = 'ggml-large-v3-turbo.bin';
const MODEL_URL = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODEL_FILE}`;
const MIN_MODEL_BYTES = 100 * 1024 * 1024;

export type ModelProgressListener = (info: { kind: 'start' | 'progress' | 'done' | 'error'; downloadedBytes?: number; totalBytes?: number; error?: string }) => void;

const progressListeners = new Set<ModelProgressListener>();

export function onModelProgress(cb: ModelProgressListener): () => void {
  progressListeners.add(cb);
  return () => progressListeners.delete(cb);
}

function emit(info: Parameters<ModelProgressListener>[0]): void {
  for (const cb of progressListeners) {
    try {
      cb(info);
    } catch {
      // ignore
    }
  }
}

export function getModelPath(modelName = MODEL_FILE): string {
  const safeName = validateModelName(modelName);
  const modelDir = join(app.getPath('userData'), 'models');
  return resolveInsideDir(modelDir, safeName);
}

/**
 * Whisper.cpp ggml model files start with the 4-byte magic "ggml" or "lmgg"
 * (latter for some quantized variants). Plus the file should be far larger
 * than any HTTP redirect body.
 */
function isValidModel(path: string): boolean {
  try {
    const stat = statSync(path);
    if (stat.size < MIN_MODEL_BYTES) return false;
    const fd = openSync(path, 'r');
    const buf = Buffer.alloc(4);
    readSync(fd, buf, 0, 4, 0);
    closeSync(fd);
    const magic = buf.toString('ascii');
    return magic === 'ggml' || magic === 'lmgg';
  } catch {
    return false;
  }
}

function followRedirects(url: string, depth = 0): Promise<NodeJS.ReadableStream & { headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    if (depth > 8) return reject(new Error('Too many redirects'));
    const req = get(url, (res) => {
      const status = res.statusCode ?? 500;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        followRedirects(res.headers.location, depth + 1).then(resolve, reject);
        return;
      }
      if (status >= 400) {
        res.resume();
        reject(new Error(`Failed to download model: HTTP ${status}`));
        return;
      }
      resolve(res as any);
    });
    req.setTimeout(60_000, () => {
      req.destroy(new Error('Connection timeout downloading model'));
    });
    req.on('error', reject);
  });
}

async function downloadWithCurl(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/bin/curl', [
      '-fL',
      '--proto', '=https',
      '--tlsv1.2',
      '--retry', '3',
      '--retry-delay', '2',
      '-o', dest,
      url
    ]);
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`curl exited ${code}: ${stderr.slice(-300)}`));
    });
  });
}

async function downloadWithNodeHttps(url: string, dest: string): Promise<void> {
  const response = await followRedirects(url);
  const totalBytes = Number(response.headers['content-length']) || 0;
  let downloadedBytes = 0;
  emit({ kind: 'progress', downloadedBytes: 0, totalBytes });
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(dest);
    response.on('data', (chunk: Buffer) => {
      downloadedBytes += chunk.length;
      emit({ kind: 'progress', downloadedBytes, totalBytes });
    });
    response.pipe(out);
    out.on('finish', () => resolve());
    out.on('error', reject);
    response.on('error', reject);
  });
}

/** Hash the file as a stream — the model is ~1.5GB, far too big to buffer. */
async function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export async function ensureModel(modelName = MODEL_FILE): Promise<string> {
  const safeName = validateModelName(modelName);
  const modelPath = getModelPath(safeName);
  const modelDir = join(app.getPath('userData'), 'models');
  mkdirSync(modelDir, { recursive: true });

  if (existsSync(modelPath)) {
    if (isValidModel(modelPath)) return modelPath;
    log(`model_invalid:${modelPath}:size=${statSync(modelPath).size}`);
    rmSync(modelPath, { force: true });
  }

  emit({ kind: 'start' });
  log(`model_download_start:${MODEL_URL}`);

  // Prefer curl on macOS — it follows redirects, retries, and validates
  // SSL certs out of the box. On Windows use Node's https, which also
  // reports download progress to the Hub.
  try {
    if (process.platform === 'darwin' && existsSync('/usr/bin/curl')) {
      await downloadWithCurl(MODEL_URL, modelPath);
    } else {
      await downloadWithNodeHttps(MODEL_URL, modelPath);
    }
  } catch (err) {
    rmSync(modelPath, { force: true });
    emit({ kind: 'error', error: String(err) });
    throw err;
  }

  if (!isValidModel(modelPath)) {
    rmSync(modelPath, { force: true });
    const errMsg = 'Downloaded model failed validation (bad magic or too small). Server may have returned an HTML error page.';
    emit({ kind: 'error', error: errMsg });
    throw new Error(errMsg);
  }

  const digest = await sha256File(modelPath);
  log(`model_sha256:${digest}`);

  log(`model_download_done:${modelPath}:size=${statSync(modelPath).size}`);
  emit({ kind: 'done' });
  return modelPath;
}

export async function warmupWhisperCli(): Promise<{ available: boolean; path: string; error?: string }> {
  return ensureWhisperCli();
}

export function isModelReady(modelName = MODEL_FILE): boolean {
  return isValidModel(getModelPath(modelName));
}
