import { GlobalKeyboardListener, IGlobalKeyEvent } from 'node-global-key-listener';
import { log } from './logger';

type Callbacks = {
  onDown: () => void;
  onUp: () => void;
  onTap?: (tapCount: number) => void;
  onCancel?: () => void;
};

export type CaptureCallback = (key: string) => void;
export type KeyEventCallback = (event: { name: string; state: string; ts: number }) => void;

export class HotkeyService {
  private listener: GlobalKeyboardListener | null = null;
  private down = false;
  private debounceMs = 80;
  private lastToggle = 0;
  private downAt = 0;
  private tapCount = 0;
  private tapWindowMs = 600;
  private lastTapAt = 0;
  private currentKey = '';
  private currentCallbacks: Callbacks | null = null;
  private mainListener: ((e: IGlobalKeyEvent) => void) | null = null;

  private captureMode = false;
  private captureCallback: CaptureCallback | null = null;
  private captureFilter: ((name: string) => boolean) | null = null;
  private eventListeners = new Set<KeyEventCallback>();
  private lastEventAt = 0;
  private startupOk = false;
  private startupError: string | null = null;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private restartBackoffMs = 0;

  private matchesKey(configured: string, eventName: string): boolean {
    const c = configured.trim().toUpperCase();
    const e = eventName.trim().toUpperCase();
    if (c === e) return true;
    if (c === 'FN' || c === 'FUNCTION') return e === 'FN' || e === 'FUNCTION';
    if (c === 'RIGHT ALT' || c === 'RALT') return e === 'RIGHT ALT' || e === 'RALT' || e === 'ALT GR';
    return false;
  }

  diagnostics(): { listenerActive: boolean; startupOk: boolean; startupError: string | null; lastEventAt: number } {
    const recent = this.lastEventAt > 0 && Date.now() - this.lastEventAt < 60_000;
    return {
      listenerActive: recent,
      startupOk: this.startupOk,
      startupError: this.startupError,
      lastEventAt: this.lastEventAt
    };
  }

  private ensureListener(): GlobalKeyboardListener {
    if (!this.listener) {
      this.listener = new GlobalKeyboardListener({
        windows: {
          onError: (code) => {
            this.startupOk = false;
            this.startupError = `WinKeyServer error: ${code}`;
            log(`hotkey_win_error:${code}`);
            this.scheduleRestart();
          }
        },
        mac: {
          onError: (code) => {
            this.startupOk = false;
            this.startupError = `MacKeyServer error: ${code}`;
            log(`hotkey_mac_error:${code}`);
            this.scheduleRestart();
          }
        }
      });
    }
    return this.listener;
  }

  private scheduleRestart(): void {
    if (!this.currentCallbacks) return;
    this.restartBackoffMs = Math.min(30_000, Math.max(2_000, this.restartBackoffMs * 2 || 2_000));
    setTimeout(() => {
      log('hotkey_watchdog_restart');
      this.restartListener();
    }, this.restartBackoffMs);
  }

  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      if (!this.startupOk) return;
      if (this.lastEventAt > 0) return;
      if (Date.now() - (this as unknown as { registeredAt?: number }).registeredAt! < 15_000) return;
      this.scheduleRestart();
    }, 30_000);
  }

  restartListener(): void {
    if (this.listener && this.mainListener) {
      try {
        this.listener.removeListener(this.mainListener);
      } catch {
        // ignore
      }
    }
    if (this.listener) {
      try {
        const lst = this.listener as unknown as { kill?: () => void };
        lst.kill?.();
      } catch {
        // ignore
      }
    }
    this.listener = null;
    this.mainListener = null;
    this.startupOk = false;
    this.startupError = null;
    this.lastEventAt = 0;

    if (this.currentCallbacks) {
      const cb = this.currentCallbacks;
      const key = this.currentKey;
      this.currentCallbacks = null;
      this.register(key, cb);
    }
  }

  onKeyEvent(cb: KeyEventCallback): () => void {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  startCapture(cb: CaptureCallback, filter?: (name: string) => boolean): void {
    this.captureMode = true;
    this.captureCallback = cb;
    this.captureFilter = filter ?? null;
  }

  cancelCapture(): void {
    this.captureMode = false;
    this.captureCallback = null;
    this.captureFilter = null;
  }

  register(key: string, callbacks: Callbacks): void {
    this.currentKey = key;
    this.currentCallbacks = callbacks;
    (this as unknown as { registeredAt: number }).registeredAt = Date.now();

    const listener = this.ensureListener();

    const handler = (event: IGlobalKeyEvent) => {
      if (!event.name) return;
      this.lastEventAt = Date.now();
      this.restartBackoffMs = 0;

      const evtPayload = { name: event.name, state: event.state ?? '', ts: Date.now() };
      for (const l of this.eventListeners) l(evtPayload);

      if (this.captureMode && event.state === 'DOWN') {
        const name = event.name.toUpperCase();
        const allowed = this.captureFilter ? this.captureFilter(name) : true;
        if (allowed) {
          const cb = this.captureCallback;
          this.cancelCapture();
          if (cb) cb(name);
          return;
        }
      }

      if (event.state === 'DOWN' && event.name.toUpperCase() === 'ESCAPE') {
        if (this.down && callbacks.onCancel) {
          callbacks.onCancel();
          this.down = false;
          this.tapCount = 0;
          return;
        }
      }

      if (!this.matchesKey(this.currentKey, event.name)) return;
      const now = Date.now();
      if (now - this.lastToggle < this.debounceMs) return;
      this.lastToggle = now;

      if (event.state === 'DOWN' && !this.down) {
        this.down = true;
        this.downAt = now;
        callbacks.onDown();
      }
      if (event.state === 'UP' && this.down) {
        this.down = false;
        callbacks.onUp();
        const pressDuration = now - this.downAt;
        if (pressDuration <= 250 && callbacks.onTap) {
          if (now - this.lastTapAt > this.tapWindowMs) this.tapCount = 0;
          this.tapCount += 1;
          this.lastTapAt = now;
          callbacks.onTap(this.tapCount);
        } else {
          this.tapCount = 0;
        }
      }
    };

    this.mainListener = handler;
    void listener.addListener(handler).then(() => {
      this.startupOk = true;
      this.startupError = null;
      this.startWatchdog();
    }).catch((e) => {
      this.startupOk = false;
      this.startupError = String(e);
      log(`hotkey_add_listener_failed:${String(e)}`);
      this.scheduleRestart();
    });
  }

  update(key: string): void {
    if (!this.currentCallbacks) {
      this.currentKey = key;
      return;
    }
    if (this.listener && this.mainListener) {
      try {
        this.listener.removeListener(this.mainListener);
      } catch {
        // ignore
      }
      this.mainListener = null;
    }
    this.register(key, this.currentCallbacks);
  }
}
