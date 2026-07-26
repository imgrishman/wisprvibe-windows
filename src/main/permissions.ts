import { systemPreferences, shell } from 'electron';
import type { PermissionSnapshot, PermissionState } from '../shared/types';

function mapMedia(status: string): PermissionState {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  if (status === 'restricted') return 'restricted';
  return 'unknown';
}

interface SnapshotInputs {
  inputMonitoringHint?: PermissionState;
}

let cachedSnapshot: PermissionSnapshot | null = null;
let cachedSnapshotAt = 0;
const SNAPSHOT_TTL_MS = 2_500;

export async function getPermissionSnapshot(inputs: SnapshotInputs = {}, force = false): Promise<PermissionSnapshot> {
  const now = Date.now();
  if (!force && cachedSnapshot && now - cachedSnapshotAt < SNAPSHOT_TTL_MS) {
    if (inputs.inputMonitoringHint) {
      return { ...cachedSnapshot, inputMonitoring: inputs.inputMonitoringHint };
    }
    return cachedSnapshot;
  }

  const mic = mapMedia(systemPreferences.getMediaAccessStatus('microphone'));
  const snapshot: PermissionSnapshot = {
    microphone: mic,
    inputMonitoring: inputs.inputMonitoringHint ?? 'granted',
    accessibility: 'granted'
  };
  cachedSnapshot = snapshot;
  cachedSnapshotAt = Date.now();
  return snapshot;
}

export type PermissionMode =
  | 'full'
  | 'recordOnly'
  | 'settingsOnly';

export function derivePermissionMode(snapshot: PermissionSnapshot): PermissionMode {
  if (snapshot.microphone !== 'granted') return 'settingsOnly';
  return 'full';
}

export async function requestMicrophone(): Promise<boolean> {
  // askForMediaAccess is macOS-only; Windows prompts via getUserMedia in the
  // recorder window instead (see RecorderBridge.requestMicrophoneAccess).
  if (process.platform !== 'darwin') return false;
  return systemPreferences.askForMediaAccess('microphone');
}

export function openSystemPrivacyPane(): void {
  shell.openExternal('ms-settings:privacy');
}

export function openMicrophonePane(): void {
  shell.openExternal('ms-settings:privacy-microphone');
}

export function openInputMonitoringPane(): void {
  // Global hotkeys on Windows do not use a separate TCC-style pane.
  shell.openExternal('ms-settings:privacy');
}

export function openAccessibilityPane(): void {
  shell.openExternal('ms-settings:privacy');
}

export function requestAccessibilityPrompt(): boolean {
  return true;
}
