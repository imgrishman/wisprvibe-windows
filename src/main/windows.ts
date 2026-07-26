import { BrowserWindow, nativeImage, screen, type BrowserWindowConstructorOptions, type WebPreferences } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { log } from './logger';
import { assetPath } from './paths';

const windowIcon = (() => {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon.icns';
  const p = assetPath(name);
  return existsSync(p) ? nativeImage.createFromPath(p) : undefined;
})();

const renderer = process.env.VITE_DEV_SERVER_URL;

function rendererFile(page: string): string {
  return join(__dirname, '../../renderer/src/renderer', page);
}

function loadRendererPage(win: BrowserWindow, page: string): void {
  if (renderer) {
    void win.loadURL(`${renderer}/src/renderer/${page}`);
    return;
  }
  void win.loadFile(rendererFile(page));
}

function preloadPath(): string {
  return join(__dirname, '../../preload/preload/preload.js');
}

function welcomePreloadPath(): string {
  return join(__dirname, '../../preload/preload/welcomePreload.js');
}

function secureWebPreferences(preload: string): WebPreferences {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    backgroundThrottling: false
  };
}

function guardNavigation(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const allowed =
      url.startsWith('file://') ||
      (renderer ? url.startsWith(renderer) : false);
    if (!allowed) event.preventDefault();
  });
  win.webContents.on('did-fail-load', (_event, code, desc, url) => {
    log(`window_load_failed:${code}:${desc}:${url}`);
  });
}

function macTitleBarOptions(): Pick<BrowserWindowConstructorOptions, 'titleBarStyle' | 'trafficLightPosition'> {
  if (process.platform !== 'darwin') return {};
  return {
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 }
  };
}

export function welcomeHtmlPath(): string {
  return assetPath('welcome/welcome.html');
}

export function createFlowBarWindow(): BrowserWindow {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  const winWidth = 480;
  const winHeight = 96;
  const win = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: Math.floor(x + (width - winWidth) / 2),
    y: Math.floor(y + height - winHeight - 12),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    show: false,
    hasShadow: false,
    webPreferences: secureWebPreferences(preloadPath())
  });
  guardNavigation(win);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  loadRendererPage(win, 'orb/orb.html');
  return win;
}

export function setFlowBarInteractive(win: BrowserWindow, interactive: boolean): void {
  if (win.isDestroyed()) return;
  if (interactive) {
    win.setIgnoreMouseEvents(false);
  } else {
    win.setIgnoreMouseEvents(true, { forward: true });
  }
}

export function createHubWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 880,
    minHeight: 560,
    show: false,
    title: 'WisprVibe',
    icon: windowIcon,
    backgroundColor: '#0a0b0f',
    ...macTitleBarOptions(),
    webPreferences: secureWebPreferences(preloadPath())
  });
  guardNavigation(win);
  loadRendererPage(win, 'hub/hub.html');
  win.on('close', (e) => {
    e.preventDefault();
    win.hide();
  });
  return win;
}

export function createWelcomeWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1040,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    show: false,
    title: 'Welcome to WisprVibe',
    icon: windowIcon,
    backgroundColor: '#0a0b0f',
    ...macTitleBarOptions(),
    webPreferences: secureWebPreferences(welcomePreloadPath())
  });
  guardNavigation(win);
  const html = welcomeHtmlPath();
  if (existsSync(html)) {
    void win.loadFile(html);
  } else {
    void win.loadURL(`data:text/html;charset=utf-8,<h1>Welcome guide not found</h1>`);
  }
  return win;
}

export function createRecorderWindow(): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    webPreferences: secureWebPreferences(preloadPath())
  });
  guardNavigation(win);
  loadRendererPage(win, 'recorder.html');
  return win;
}
