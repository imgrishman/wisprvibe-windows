// Capture deterministic screenshots of the Hub for the bundled welcome guide.
// Boots vite + electron with mocked permissions / dictionary / history so the
// captured UI is consistent across runs.
import { _electron as electron } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const outDir = resolve('assets/welcome');
mkdirSync(outDir, { recursive: true });

const vite = spawn('npx', ['vite'], {
  stdio: 'pipe',
  cwd: resolve('.'),
  env: { ...process.env }
});
let viteReady = false;
vite.stdout.on('data', (d) => {
  const s = d.toString();
  if (s.includes('localhost:5173')) viteReady = true;
});
vite.stderr.on('data', (d) => {
  process.stderr.write(`[vite] ${d}`);
});
for (let i = 0; i < 60 && !viteReady; i++) await sleep(250);
if (!viteReady) {
  vite.kill();
  throw new Error('vite did not start within 15s');
}

const electronApp = await electron.launch({
  executablePath: resolve('node_modules/.bin/electron'),
  args: ['.'],
  env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173', VOICEFLOW_SCREENSHOT_MODE: '1' }
});

async function findHub() {
  for (let i = 0; i < 30; i++) {
    for (const p of electronApp.windows()) {
      try {
        const url = p.url();
        if (url.includes('hub.html')) return p;
      } catch {
        // ignore
      }
    }
    await sleep(300);
  }
  throw new Error('hub window not found');
}

async function ensureSize(page, w = 1280, h = 820) {
  await electronApp.evaluate(async ({ BrowserWindow }, args) => {
    const wins = BrowserWindow.getAllWindows();
    const hub = wins.find((win) => win.webContents.getURL().includes('hub.html'));
    if (hub) {
      hub.setSize(args.w, args.h);
      hub.center();
      hub.show();
      hub.focus();
    }
  }, { w, h });
  await sleep(400);
}

async function clickNav(page, label) {
  await page.getByRole('button', { name: new RegExp(`^\\s*${label}\\s*$`) }).first().click({ force: true });
  await sleep(550);
}

async function shoot(page, name) {
  const path = resolve(outDir, `${name}.png`);
  await page.screenshot({ path, omitBackground: false });
  console.log('captured', path);
}

try {
  const hub = await findHub();
  await ensureSize(hub);

  // Force the welcome page section sequence with deterministic data.
  await hub.evaluate(async () => {
    // Stub permissions & whisper status so badges look "ready" in screenshots.
    const w = window;
    w.__voiceflowDemo = true;
  });

  // 1. Home
  await clickNav(hub, 'Home');
  await shoot(hub, 'home');

  // 2. Settings
  await clickNav(hub, 'Settings');
  await shoot(hub, 'settings');

  // 3. History
  await clickNav(hub, 'History');
  await shoot(hub, 'history');

  // 4. Dictionary
  await clickNav(hub, 'Dictionary');
  await shoot(hub, 'dictionary');

  // 5. Snippets
  await clickNav(hub, 'Snippets');
  await shoot(hub, 'snippets');
} finally {
  await electronApp.close();
  vite.kill('SIGTERM');
  await sleep(300);
}

console.log('All screenshots captured into', outDir);
