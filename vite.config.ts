import { defineConfig } from 'vite';

export default defineConfig({
  base: '/jackhammerjman/',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1600,
  },
  server: {
    host: true,
    port: 5173,
  },
});
