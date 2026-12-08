import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react()],
  preview: { proxy: { '/api': process.env.VITE_API_TARGET ?? 'http://127.0.0.1:8010' } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': process.env.VITE_API_TARGET ?? 'http://127.0.0.1:8010' },
  },
});
