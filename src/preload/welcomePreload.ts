import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('voiceFlowWelcome', {
  run: (action: string) => ipcRenderer.invoke('voiceflow:welcome:action', action)
});
