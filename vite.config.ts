import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// VITE_BASE lets the static frontend be hosted under a sub-path
// (e.g. GitHub Pages /discordreforge/). Default keeps the single-origin setup.
export default defineConfig({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  base: ((globalThis as any).process?.env?.VITE_BASE as string | undefined) || '/',
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:3001', ws: true },
    },
  },
});
