import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Packages are imported by name (@prismline/...), never by reaching across directories.
const crossPackageImports = {
  group: ['**/packages/**', '**/apps/**', '../../*', '../../../*'],
  message: 'Import other workspaces by package name (@prismline/...), not by relative path.',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      // metaswarm-provided tooling, not Prismline source
      'scripts/beads-*.ts',
      'bin/**',
      '.beads/**',
      '.claude/**',
      '.metaswarm/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['packages/**/*.ts', 'apps/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [crossPackageImports] }],
    },
  },
  {
    // The engine and contracts are pure TypeScript: no Phaser, no browser or Node APIs.
    files: ['packages/game-engine/**/*.ts', 'packages/game-contracts/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            crossPackageImports,
            {
              group: ['phaser', 'phaser/*'],
              message: 'The engine and contracts must not depend on Phaser.',
            },
            {
              group: ['node:*', 'fs', 'path', 'os', 'child_process'],
              message: 'The engine and contracts must not use Node APIs.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'localStorage',
        'sessionStorage',
        'requestAnimationFrame',
        'performance',
        'process',
      ],
    },
  },
);
