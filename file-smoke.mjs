import { chromium } from 'playwright';

const appRoot = '/Users/grish/Dev/Voice/dist/renderer/src/renderer';
const pages = [
  { name: 'hub', path: `${appRoot}/hub/hub.html`, expect: 'WisprVibe' },
  { name: 'orb', path: `${appRoot}/orb/orb.html`, expect: 'WisprVibe' }
];

const browser = await chromium.launch({
  headless: true,
  args: ['--disable-web-security', '--allow-file-access-from-files']
});
const ctx = await browser.newContext();

for (const p of pages) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console:${msg.text()}`);
  });

  const url = `file://${p.path}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);

  const text = await page.locator('body').innerText().catch(() => '');
  if (!text.includes(p.expect)) {
    console.log(`[debug] ${p.name} text='${text.slice(0,200)}'`);
    if (errors.length) {
      console.log(`[debug] ${p.name} errors:`);
      for (const e of errors) console.log(' -', e);
    }
    throw new Error(`${p.name}: missing expected text. Got: ${text}`);
  }
  console.log('[ok]', p.name);
  await page.close();
}

await browser.close();
