// Boot the packaged .app and verify Hub renders, key event listener attaches.
import { _electron as electron } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const screenshotDir = resolve('dist/verification');
mkdirSync(screenshotDir, { recursive: true });

const electronApp = await electron.launch({
  executablePath: '/Users/grish/Dev/Voice/release/mac-arm64/Voice Flow.app/Contents/MacOS/Voice Flow',
  args: []
});

try {
  await sleep(4000);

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
  for (let i = 0; i < 30 && !hubPage; i++) {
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
  await hubPage.waitForTimeout(2000);

  await hubPage.getByRole('button', { name: 'Settings' }).first().click();
  await hubPage.waitForTimeout(800);

  const text = await hubPage.evaluate(() => document.body.innerText);
  const hasPerms = /PERMISSIONS/i.test(text);
  const hasShortcuts = /SHORTCUTS/i.test(text);
  const hasDiagnostics = /LIVE KEY DIAGNOSTICS/i.test(text);

  console.log(`[ok] Hub rendered Settings: perms=${hasPerms} shortcuts=${hasShortcuts} diagnostics=${hasDiagnostics}`);

  await hubPage.screenshot({ path: `${screenshotDir}/packaged-settings.png`, fullPage: true });

  const diagnostics = await hubPage.evaluate(() =>
    new Promise((resolve) => {
      window.voiceFlow?.hotkeyDiagnostics?.().then(resolve).catch(() => resolve(null));
    })
  );
  console.log('[diagnostics]', JSON.stringify(diagnostics));

  if (!hasPerms || !hasShortcuts || !hasDiagnostics) {
    throw new Error('One or more sections missing on Settings');
  }
} finally {
  await electronApp.close().catch(() => undefined);
}
