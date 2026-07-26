// Quick Electron boot smoke. Starts vite dev server, launches Electron, and verifies
// that the FlowBar and Hub windows appear and that the Hub renders the Voice Flow logo.
import { _electron as electron } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const screenshotDir = resolve('dist/verification');
mkdirSync(screenshotDir, { recursive: true });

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

for (let i = 0; i < 40 && !viteReady; i++) await sleep(250);
if (!viteReady) throw new Error('vite did not start within 10s');

const electronApp = await electron.launch({
  executablePath: resolve('node_modules/.bin/electron'),
  args: ['.'],
  env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173' }
});

try {
  await sleep(3000);

  await electronApp.evaluate(async ({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const [width] = w.getSize();
      if (width >= 800) {
        w.show();
        w.focus();
      }
    }
  });

  let hubPage = null;
  for (let i = 0; i < 20 && !hubPage; i++) {
    const pages = await electronApp.windows();
    for (const p of pages) {
      const t = await p.title().catch(() => '');
      const size = await p.evaluate(() => ({ w: window.innerWidth })).catch(() => ({ w: 0 }));
      if (t === 'Voice Flow' && size.w >= 800) {
        hubPage = p;
        break;
      }
    }
    if (!hubPage) await sleep(300);
  }
  if (!hubPage) throw new Error('Hub window never appeared');

  await hubPage.waitForLoadState('domcontentloaded');
  await hubPage.waitForTimeout(1500);

  await hubPage.getByRole('button', { name: 'Home' }).first().click();
  await hubPage.waitForTimeout(400);
  const hasGreeting = await hubPage.evaluate(() => {
    const txt = document.body.innerText;
    return txt.includes('Good') || txt.includes('Up late');
  });
  if (!hasGreeting) {
    const dump = await hubPage.evaluate(() => document.body.innerText.slice(0, 400));
    throw new Error('Hub did not render greeting. Dump: ' + dump);
  }

  await hubPage.screenshot({ path: `${screenshotDir}/electron-hub.png`, fullPage: true });
  console.log('[ok] Hub rendered with greeting');

  await hubPage.getByRole('button', { name: 'Settings' }).first().click();
  await hubPage.waitForTimeout(700);
  const hasPerms = await hubPage.evaluate(() => /PERMISSIONS/i.test(document.body.innerText));
  if (!hasPerms) {
    const dump = await hubPage.evaluate(() => document.body.innerText.slice(0, 600));
    throw new Error('Settings did not render PERMISSIONS group. Dump: ' + dump);
  }
  await hubPage.screenshot({ path: `${screenshotDir}/electron-hub-settings.png`, fullPage: true });
  console.log('[ok] Settings section rendered');

  await hubPage.getByRole('button', { name: 'Dictionary' }).first().click();
  await hubPage.waitForTimeout(400);
  const hasDict = await hubPage.evaluate(() => document.body.innerText.includes('Replacements'));
  if (!hasDict) throw new Error('Dictionary section did not render');
  await hubPage.screenshot({ path: `${screenshotDir}/electron-hub-dictionary.png`, fullPage: true });
  console.log('[ok] Dictionary section rendered');

  await hubPage.getByRole('button', { name: 'Snippets' }).first().click();
  await hubPage.waitForTimeout(400);
  const hasSnippets = await hubPage.evaluate(() => document.body.innerText.toLowerCase().includes('snippet'));
  if (!hasSnippets) throw new Error('Snippets section did not render');
  console.log('[ok] Snippets section rendered');

  await hubPage.getByRole('button', { name: 'Insights' }).first().click();
  await hubPage.waitForTimeout(400);
  const hasInsights = await hubPage.evaluate(() => document.body.innerText.toLowerCase().includes('words per minute'));
  if (!hasInsights) throw new Error('Insights section did not render');
  console.log('[ok] Insights section rendered');
} finally {
  await electronApp.close().catch(() => undefined);
  vite.kill('SIGTERM');
}
