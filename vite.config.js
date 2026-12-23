import { defineConfig } from 'vite';
import { shiftEditorPlugin } from './editor/vitePlugin.js';

// GitHub Pages serwuje grę z podkatalogu /<repozytorium>/; w Actions nazwa bierze się z repozytorium.
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'PixelStorm';
const webBase = process.env.BASE_PATH ?? `/${repoName}/`;

export default defineConfig(({ mode }) => ({
  // Edytor dyżurów: `npm run editor` (nie trafia do builda gry).
  plugins: mode === 'editor' ? [shiftEditorPlugin()] : [],
  // './' wymaga Electron (file://); build przeglądarkowy: `npm run build:web` -> dist-web/.
  base: mode === 'web' ? webBase : './',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000, outDir: mode === 'web' ? 'dist-web' : 'dist' },
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
}));
