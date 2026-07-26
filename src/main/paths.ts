import { app } from 'electron';
import { join } from 'node:path';

export function assetPath(file: string): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, file);
  }
  return join(__dirname, '../../../resources', file);
}
