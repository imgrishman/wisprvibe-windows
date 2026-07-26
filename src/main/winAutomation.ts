import { spawn, type ChildProcess } from 'node:child_process';
import { log } from './logger';

/**
 * Persistent PowerShell worker for low-latency Windows automation.
 *
 * Spawning powershell.exe + Add-Type per keystroke costs 0.5-1s. Instead we
 * keep one hidden PowerShell process alive that compiles the .NET helpers
 * once and then serves commands over stdin/stdout, one line per request.
 */
const WORKER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class WVNative { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid); }'
[Console]::Out.WriteLine('ready')
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Split(' ', 2)
  try {
    switch ($parts[0]) {
      'paste' { [System.Windows.Forms.SendKeys]::SendWait('^v'); [Console]::Out.WriteLine('ok') }
      'enter' { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); [Console]::Out.WriteLine('ok') }
      'type' {
        $t = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
        [System.Windows.Forms.SendKeys]::SendWait($t)
        [Console]::Out.WriteLine('ok')
      }
      'fg' {
        $h = [WVNative]::GetForegroundWindow()
        $p = 0
        [void][WVNative]::GetWindowThreadProcessId($h, [ref]$p)
        $n = ''
        if ($p -gt 0) { $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName }
        [Console]::Out.WriteLine("fg:$n")
      }
      default { [Console]::Out.WriteLine('err:unknown_command') }
    }
  } catch {
    [Console]::Out.WriteLine('err:' + ($_.Exception.Message -replace '[\r\n]+', ' '))
  }
}
`;

interface PendingRequest {
  resolve: (line: string) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

let worker: ChildProcess | null = null;
let workerReady: Promise<void> | null = null;
let stdoutBuffer = '';
const pendingQueue: PendingRequest[] = [];

function failAllPending(reason: string): void {
  while (pendingQueue.length > 0) {
    const req = pendingQueue.shift()!;
    clearTimeout(req.timer);
    req.reject(new Error(reason));
  }
}

function handleStdoutChunk(chunk: string): void {
  stdoutBuffer += chunk;
  let newlineIndex = stdoutBuffer.indexOf('\n');
  while (newlineIndex >= 0) {
    const line = stdoutBuffer.slice(0, newlineIndex).replace(/\r$/, '');
    stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
    const req = pendingQueue.shift();
    if (req) {
      clearTimeout(req.timer);
      req.resolve(line);
    }
    newlineIndex = stdoutBuffer.indexOf('\n');
  }
}

function startWorker(): Promise<void> {
  const encoded = Buffer.from(WORKER_SCRIPT, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
  );
  worker = child;
  stdoutBuffer = '';

  child.on('exit', (code) => {
    if (worker === child) {
      worker = null;
      workerReady = null;
    }
    failAllPending(`automation worker exited (${code ?? 'null'})`);
    log(`win_automation_worker_exit:${code ?? 'null'}`);
  });
  child.on('error', (err) => {
    if (worker === child) {
      worker = null;
      workerReady = null;
    }
    failAllPending(`automation worker error: ${err.message}`);
    log(`win_automation_worker_error:${err.message}`);
  });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('automation worker did not become ready'));
    }, 10_000);

    const onData = (d: Buffer) => {
      const text = d.toString();
      if (text.includes('ready')) {
        cleanup();
        child.stdout?.on('data', (buf: Buffer) => handleStdoutChunk(buf.toString()));
        resolve();
        return;
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      child.stdout?.removeListener('data', onData);
    };

    child.stdout?.on('data', onData);
  });
}

async function ensureWorker(): Promise<ChildProcess> {
  if (worker && workerReady) {
    await workerReady;
    return worker;
  }
  workerReady = startWorker();
  await workerReady;
  if (!worker) throw new Error('automation worker failed to start');
  return worker;
}

async function request(command: string, timeoutMs = 5_000): Promise<string> {
  const child = await ensureWorker();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const index = pendingQueue.indexOf(entry);
      if (index >= 0) pendingQueue.splice(index, 1);
      reject(new Error(`automation command timed out: ${command.split(' ')[0]}`));
    }, timeoutMs);
    const entry: PendingRequest = { resolve, reject, timer };
    pendingQueue.push(entry);
    child.stdin?.write(`${command}\n`, (err) => {
      if (err) {
        const index = pendingQueue.indexOf(entry);
        if (index >= 0) pendingQueue.splice(index, 1);
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

function assertOk(line: string): void {
  if (line !== 'ok') throw new Error(line.startsWith('err:') ? line.slice(4) : `unexpected reply: ${line}`);
}

/** SendKeys treats +^%~(){}[] as control characters; wrap them in braces. */
function escapeForSendKeys(text: string): string {
  return text.replace(/[+^%~()[\]{}]/g, '{$&}');
}

export async function sendPasteShortcut(): Promise<void> {
  assertOk(await request('paste'));
}

export async function sendEnterKey(): Promise<void> {
  assertOk(await request('enter'));
}

export async function sendTextKeystrokes(text: string): Promise<void> {
  if (!text) return;
  const payload = Buffer.from(escapeForSendKeys(text), 'utf8').toString('base64');
  assertOk(await request(`type ${payload}`, 15_000));
}

/** Name of the process owning the foreground window (lowercase, no .exe). */
export async function foregroundProcessName(): Promise<string> {
  const line = await request('fg');
  if (!line.startsWith('fg:')) return '';
  return line.slice(3).trim().toLowerCase();
}

/** Compile the .NET helpers ahead of the first dictation. */
export function prewarmAutomationWorker(): void {
  void ensureWorker().catch((err) => log(`win_automation_prewarm_failed:${String(err)}`));
}

export function stopAutomationWorker(): void {
  if (!worker) return;
  try {
    worker.stdin?.end();
    worker.kill();
  } catch {
    // ignore
  }
  worker = null;
  workerReady = null;
}
