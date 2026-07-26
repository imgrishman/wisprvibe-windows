import { BrowserWindow } from 'electron';
import type { AppState } from '../shared/types';

const allowed: Record<AppState, AppState[]> = {
  Idle: ['Recording'],
  Recording: ['FinalizingAudio', 'Failed'],
  FinalizingAudio: ['Transcribing', 'Failed'],
  Transcribing: ['Delivering', 'Failed'],
  Delivering: ['Done', 'Failed'],
  Done: ['Idle'],
  Failed: ['Idle']
};

export class AppStateMachine {
  private state: AppState = 'Idle';

  get current(): AppState {
    return this.state;
  }

  transition(next: AppState, orbWindow?: BrowserWindow | null): boolean {
    if (!allowed[this.state].includes(next)) return false;
    this.state = next;
    orbWindow?.webContents.send('voiceflow:state', next);
    return true;
  }

  force(next: AppState, orbWindow?: BrowserWindow | null): void {
    this.state = next;
    orbWindow?.webContents.send('voiceflow:state', next);
  }
}
