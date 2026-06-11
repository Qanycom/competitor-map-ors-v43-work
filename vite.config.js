import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Important for packaged Electron app loaded through file://
  // Without this Vite generates /assets/... paths and the installed app opens as a blank white window.
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
