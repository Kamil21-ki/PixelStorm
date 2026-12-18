import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // wymagane dla Electrona (file://)
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
});
