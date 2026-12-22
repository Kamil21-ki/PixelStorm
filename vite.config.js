import { defineConfig } from 'vite';
import { shiftEditorPlugin } from './editor/vitePlugin.js';

export default defineConfig(({ mode }) => ({
  // Edytor dyżurów: `npm run editor` (nie trafia do builda gry).
  plugins: mode === 'editor' ? [shiftEditorPlugin()] : [],
  base: './', // wymagane dla Electrona (file://)
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
}));
