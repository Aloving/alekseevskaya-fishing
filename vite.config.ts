import { defineConfig } from 'vitest/config';

const apiTarget = process.env['VITE_API_PROXY_TARGET'] ?? 'http://127.0.0.1:3001';

export default defineConfig({
  base: './',
  server: {
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/admin': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
