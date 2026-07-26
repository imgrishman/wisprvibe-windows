import { log } from './logger';

/** Log unhandled errors instead of letting Electron exit silently. */
export function installCrashGuard(): void {
  process.on('unhandledRejection', (reason) => {
    log(`unhandled_rejection:${String(reason)}`);
  });
  process.on('uncaughtException', (error) => {
    log(`uncaught_exception:${error?.stack ?? String(error)}`);
  });
}
