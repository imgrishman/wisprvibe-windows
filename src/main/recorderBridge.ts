import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureAudioDir } from './recovery';

export interface RecordingResult {
  wavPath: string;
  durationMs: number;
  id: string;
}

export type AmplitudeListener = (amplitude: number) => void;

const MAX_WAV_BYTES = 250 * 1024 * 1024;

type StopPayload = {
  wavBytes?: ArrayBuffer;
  wavBase64?: string;
  error?: string;
};

export class RecorderBridge {
  private startedAt = 0;
  private amplitudeListeners = new Set<AmplitudeListener>();
  private amplitudeRegistered = false;
  private pendingStopHandlers = new Map<string, (_event: IpcMainEvent, payload: StopPayload) => void>();

  constructor(private recorderWindow: BrowserWindow) {
    this.registerAmplitudeChannel();
  }

  updateWindow(win: BrowserWindow): void {
    this.recorderWindow = win;
  }

  private registerAmplitudeChannel(): void {
    if (this.amplitudeRegistered) return;
    this.amplitudeRegistered = true;
    ipcMain.on('voiceflow:recorder:amplitude', (_event, payload: { value: number }) => {
      const v = Math.max(0, Math.min(1, Number(payload?.value ?? 0)));
      for (const cb of this.amplitudeListeners) cb(v);
    });
  }

  onAmplitude(cb: AmplitudeListener): () => void {
    this.amplitudeListeners.add(cb);
    return () => {
      this.amplitudeListeners.delete(cb);
    };
  }

  async start(): Promise<{ ok: boolean; error?: string }> {
    if (this.recorderWindow.isDestroyed()) {
      return { ok: false, error: 'Recorder window is not available.' };
    }
    this.startedAt = Date.now();
    return new Promise((resolve) => {
      const channel = `voiceflow:recorder:started:${randomUUID()}`;
      const timer = setTimeout(() => {
        ipcMain.removeListener(channel, onReply);
        resolve({ ok: false, error: 'Recorder did not respond. Check microphone permission.' });
      }, 8_000);

      const onReply = (_event: IpcMainEvent, payload: { ok?: boolean; error?: string }) => {
        clearTimeout(timer);
        ipcMain.removeListener(channel, onReply);
        if (payload?.ok) resolve({ ok: true });
        else resolve({ ok: false, error: payload?.error ?? 'Microphone unavailable.' });
      };

      ipcMain.on(channel, onReply);
      this.recorderWindow.webContents.send('voiceflow:recorder:start', { replyChannel: channel });
    });
  }

  async cancel(): Promise<void> {
    if (this.recorderWindow.isDestroyed()) return;
    this.recorderWindow.webContents.send('voiceflow:recorder:cancel');
  }

  async prewarmMicrophone(): Promise<void> {
    if (this.recorderWindow.isDestroyed()) return;
    this.recorderWindow.webContents.send('voiceflow:recorder:prewarm');
  }

  private decodeWavPayload(payload: StopPayload): Buffer {
    if (payload.wavBytes) {
      const buf = Buffer.from(payload.wavBytes);
      if (buf.byteLength > MAX_WAV_BYTES) {
        throw new Error('Recording is too large to process.');
      }
      return buf;
    }
    if (payload.wavBase64) {
      const buf = Buffer.from(payload.wavBase64, 'base64');
      if (buf.byteLength > MAX_WAV_BYTES) {
        throw new Error('Recording is too large to process.');
      }
      return buf;
    }
    return Buffer.alloc(0);
  }

  async stop(persistent: boolean): Promise<RecordingResult> {
    if (this.recorderWindow.isDestroyed()) {
      throw new Error('Recorder window is not available.');
    }
    return new Promise((resolve, reject) => {
      const channel = `voiceflow:recorder:stopped:${randomUUID()}`;
      const timer = setTimeout(() => {
        const handler = this.pendingStopHandlers.get(channel);
        if (handler) {
          ipcMain.removeListener(channel, handler);
          this.pendingStopHandlers.delete(channel);
        }
        reject(new Error('Recorder stop timeout'));
      }, 20_000);

      const handler = async (_event: IpcMainEvent, payload: StopPayload) => {
        clearTimeout(timer);
        this.pendingStopHandlers.delete(channel);
        try {
          const wavBuf = this.decodeWavPayload(payload);
          if (wavBuf.byteLength === 0) {
            const reason =
              payload.error === 'audio_too_short' ? 'Hold the hotkey longer — recording was too short.' :
              payload.error === 'encode_failed' ? 'Audio encode failed. Try again.' :
              payload.error === 'recorder_not_active' ? 'Recorder not active. Check microphone permission.' :
              'No audio captured. Hold the hotkey while you speak.';
            throw new Error(reason);
          }
          const id = randomUUID();
          const folder = persistent ? ensureAudioDir() : join(tmpdir(), 'voiceflow');
          await mkdir(folder, { recursive: true });
          const wavPath = join(folder, `${id}.wav`);
          await writeFile(wavPath, wavBuf);
          resolve({ wavPath, durationMs: Date.now() - this.startedAt, id });
        } catch (err) {
          reject(err);
        }
      };

      this.pendingStopHandlers.set(channel, handler);
      ipcMain.once(channel, handler);
      this.recorderWindow.webContents.send('voiceflow:recorder:stop', { replyChannel: channel });
    });
  }

  async requestMicrophoneAccess(): Promise<boolean> {
    if (this.recorderWindow.isDestroyed()) return false;
    return new Promise((resolve) => {
      const channel = `voiceflow:recorder:mic:${randomUUID()}`;
      const timer = setTimeout(() => {
        ipcMain.removeAllListeners(channel);
        resolve(false);
      }, 15_000);
      ipcMain.once(channel, (_event, payload: { granted: boolean }) => {
        clearTimeout(timer);
        resolve(Boolean(payload?.granted));
      });
      this.recorderWindow.webContents.send('voiceflow:recorder:request-mic', { replyChannel: channel });
    });
  }

  async probeMicrophoneState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
    if (this.recorderWindow.isDestroyed()) return 'unknown';
    return new Promise((resolve) => {
      const channel = `voiceflow:recorder:probe:${randomUUID()}`;
      const timer = setTimeout(() => {
        ipcMain.removeAllListeners(channel);
        resolve('unknown');
      }, 5_000);
      ipcMain.once(channel, (_event, payload: { state?: string }) => {
        clearTimeout(timer);
        const state = String(payload?.state ?? 'unknown');
        if (state === 'granted' || state === 'denied' || state === 'prompt') {
          resolve(state);
          return;
        }
        resolve('unknown');
      });
      this.recorderWindow.webContents.send('voiceflow:recorder:probe-mic', { replyChannel: channel });
    });
  }
}
