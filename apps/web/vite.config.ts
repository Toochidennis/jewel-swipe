import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

export default defineConfig({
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
    rolldownOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        showcase: fileURLToPath(new URL('./showcase.html', import.meta.url)),
      },
    },
  },
});
