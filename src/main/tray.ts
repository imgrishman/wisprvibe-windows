import { Menu, Tray, nativeImage } from 'electron';
import { existsSync } from 'node:fs';
import { assetPath } from './paths';

export interface TrayHandlers {
  onOpenHome: () => void;
  onOpenHistory: () => void;
  onOpenDictionary: () => void;
  onOpenSettings: () => void;
  onStartDictation: () => void;
  onOpenWelcome: () => void;
}

export function createTray(h: TrayHandlers): Tray {
  const trayImagePath = assetPath('tray.png');
  const hasImage = existsSync(trayImagePath);
  const initial = hasImage ? nativeImage.createFromPath(trayImagePath) : nativeImage.createEmpty();

  const tray = new Tray(initial.isEmpty() ? nativeImage.createEmpty() : initial);
  tray.setToolTip('WisprVibe');
  tray.on('click', h.onOpenHome);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open WisprVibe', click: h.onOpenHome },
      { label: 'Start Dictation', click: h.onStartDictation },
      { type: 'separator' },
      { label: 'History', click: h.onOpenHistory },
      { label: 'Dictionary', click: h.onOpenDictionary },
      { label: 'Settings', click: h.onOpenSettings },
      { type: 'separator' },
      { label: 'Welcome Guide', click: h.onOpenWelcome },
      { type: 'separator' },
      { label: 'Quit WisprVibe', role: 'quit' }
    ])
  );

  // Electron + macOS: template status icons only tint correctly when marked as
  // template *after* the context menu is attached (otherwise the colored
  // bitmap path wins and the glyph looks huge / wrong vs native extras).
  if (process.platform === 'darwin' && hasImage) {
    const template = nativeImage.createFromPath(trayImagePath);
    template.setTemplateImage(true);
    tray.setImage(template);
  } else if (process.platform === 'win32' && hasImage) {
    const image = nativeImage.createFromPath(trayImagePath);
    if (!image.isEmpty()) tray.setImage(image.resize({ width: 16, height: 16 }));
  }

  return tray;
}
