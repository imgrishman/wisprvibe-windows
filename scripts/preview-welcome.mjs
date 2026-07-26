// Capture the rendered welcome window from a packaged WisprVibe.app build.
import { _electron as electron } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

mkdirSync(resolve('assets/welcome'), { recursive: true });

const electronApp = await electron.launch({
  executablePath: '/Applications/WisprVibe.app/Contents/MacOS/WisprVibe',
  args: []
});

try {
  await sleep(2500);
  await electronApp.evaluate(async ({ ipcMain, webContents }) => {
    ipcMain.emit('voiceflow:welcome:show', { sender: webContents.getAllWebContents()[0] });
  });
  await sleep(1500);

  let welcome = null;
  for (let i = 0; i < 30; i++) {
    const wins = electronApp.windows();
    welcome = wins.find((w) => {
      try { return w.url().includes('welcome.html'); } catch { return false; }
    });
    if (welcome) break;
    await sleep(300);
  }

  if (welcome) {
    await electronApp.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('welcome.html'));
      if (w) {
        w.setSize(1100, 900);
        w.center();
        w.show();
        w.focus();
      }
    });
    await sleep(1500);
    const path = resolve('assets/welcome/_packaged_welcome.png');
    await welcome.screenshot({ path, fullPage: true });
    console.log('captured', path);
  } else {
    console.log('welcome window did not appear');
  }
} finally {
  await electronApp.close();
}
