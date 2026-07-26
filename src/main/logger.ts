import { app } from 'electron';
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = () => join(app.getPath('userData'), 'logs');
const file = () => join(dir(), 'wisprvibe.log');

export function log(message: string): void {
  if (!existsSync(dir())) mkdirSync(dir(), { recursive: true });
  appendFileSync(file(), `[${new Date().toISOString()}] ${message}
`);
}
