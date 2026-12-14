import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  optimizeDeps: {
    exclude: ['input-switch-polyfill'],
  },
  build: {
    target: 'esnext',
  },
});
