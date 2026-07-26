import { _electron as electron } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const mode = process.argv[2] || 'dev';
const screenshotDir = resolve('dist/verification');
mkdirSync(screenshotDir, { recursive: true });

async function getHubPage(electronApp) {
  await electronApp.evaluate(async ({ BrowserWindow }) => {
    const hub = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Voice Flow' && win.getSize()[0] >= 800);
    if (hub) {
      hub.show();
      hub.focus();
    }
  });

  for (let i = 0; i < 24; i++) {
    const pages = await electronApp.windows();
    for (const page of pages) {
      const title = await page.title().catch(() => '');
      if (title === 'Voice Flow') {
        const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight })).catch(() => ({ w: 0, h: 0 }));
        if (size.w >= 800) return page;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Hub window not found');
}

async function runScenario(electronApp, label) {
  const page = await getHubPage(electronApp);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);

  await page.screenshot({ path: `${screenshotDir}/${label}-hub-home.png`, fullPage: true });

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${screenshotDir}/${label}-hub-settings.png`, fullPage: true });

  await page.getByRole('button', { name: 'Dictionary' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${screenshotDir}/${label}-hub-dictionary.png`, fullPage: true });

  await page.getByRole('button', { name: 'Snippets' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${screenshotDir}/${label}-hub-snippets.png`, fullPage: true });

  console.log(`[ok] ${label}: hub navigation verified`);
}

const launchOptions =
  mode === 'packaged'
    ? {
        executablePath: '/Users/grish/Dev/Voice/dist/mac-arm64/Voice Flow.app/Contents/MacOS/Voice Flow',
        args: []
      }
    : {
        executablePath: '/Users/grish/Dev/Voice/node_modules/.bin/electron',
        args: ['.']
      };

const electronApp = await electron.launch(launchOptions);

try {
  await runScenario(electronApp, mode);
} finally {
  await electronApp.close();
}
