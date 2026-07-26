import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  // When Electron loads renderer HTML via `file://...`, absolute `/assets/...` paths break.
  // Using a relative base makes script/link URLs resolve next to the HTML file.
  base: './',
  build: {
    outDir: 'dist/renderer',
    rollupOptions: {
      input: {
        orb: resolve(__dirname, 'src/renderer/orb/orb.html'),
        hub: resolve(__dirname, 'src/renderer/hub/hub.html'),
        recorder: resolve(__dirname, 'src/renderer/recorder.html')
      }
    }
  }
});
