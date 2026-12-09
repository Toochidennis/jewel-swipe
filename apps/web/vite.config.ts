import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { sitePlugin } from './config/site';

export default defineConfig({
  // BASE_PATH serves the game from a sub-folder, e.g. /jewel-swipe/ on GitHub Pages.
  base: process.env.BASE_PATH ?? '/',
  plugins: [sitePlugin(process.env.SITE_URL)],
  // Keep generated caches inside this app, even when node_modules is shared.
  cacheDir: fileURLToPath(new URL('./node_modules/.vite', import.meta.url)),
  server: {
    fs: {
      // A worktree can share node_modules with the primary checkout. Allow only
      // this font package in addition to Vite's usual workspace boundary.
      allow: [
        searchForWorkspaceRoot(fileURLToPath(new URL('.', import.meta.url))),
        fileURLToPath(
          new URL('.', import.meta.resolve('@fontsource-variable/manrope/package.json')),
        ),
      ],
    },
  },
  build: {
    target: 'es2022',
    // Phaser alone is ~1.37 MB minified (≈357 kB gzip); it gets its own long-cached chunk.
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
      output: {
        codeSplitting: { groups: [{ name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ }] },
      },
    },
  },
});
