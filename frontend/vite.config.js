import { defineConfig } from 'vite';

export default defineConfig({
  test: { setupFiles: ['src/testSetup.js'] },
  server: { proxy: { '/api': { target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000', changeOrigin: true } } },
});
