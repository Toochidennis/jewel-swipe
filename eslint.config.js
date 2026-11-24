import { builtinModules } from 'node:module';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Packages are imported by name (@prismline/...), never by reaching across directories.
const crossPackageImports = {
  group: ['**/packages/**', '**/apps/**', '../../*', '../../../*'],
  message: 'Import other workspaces by package name (@prismline/...), not by relative path.',
};

// Every Node built-in, bare and node:-prefixed (taken from Node itself, not a hand list).
// Matched as an exact specifier regex: gitignore-style patterns would also match local
// files that share a built-in's name (e.g. './constants', './events').
const nodeBuiltins = [...new Set(builtinModules.map((m) => m.replace(/^node:/, '')))];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nodeBuiltinImports = {
  regex: `^(node:.*|(${nodeBuiltins.map(escapeRegex).join('|')})(/.*)?)$`,
  message: 'The engine and contracts must not use Node APIs.',
};

// no-restricted-imports only sees static imports; these selectors cover
// dynamic import() and require() with a string literal. esquery regexes can't
// contain a literal "/", so slash() writes "/" as \x2F.
const slash = (pattern) => `/${pattern.replaceAll('/', '\\x2F')}/`;
const crossPackageDynamic = slash('^\\.\\.?/(.*/)?(packages|apps)/|^(\\.\\./){2,}');
const dynamicImport = (pattern) => [
  `ImportExpression[source.value=${pattern}]`,
  `CallExpression[callee.name='require'][arguments.0.value=${pattern}]`,
];
const crossPackageSyntax = [
  ...dynamicImport(crossPackageDynamic).map((selector) => ({
    selector,
    message: 'Import other workspaces by package name (@prismline/...), not by relative path.',
  })),
  // Template literals and computed specifiers can't be checked, so they aren't allowed.
  ...[
    "ImportExpression[source.type!='Literal']",
    "CallExpression[callee.name='require'][arguments.0.type!='Literal']",
  ].map((selector) => ({
    selector,
    message: 'Dynamic import() and require() must use a plain string literal specifier.',
  })),
];
const pureSyntax = [
  ...crossPackageSyntax,
  ...dynamicImport(slash('^phaser(/|$)')).map((selector) => ({
    selector,
    message: 'The engine and contracts must not depend on Phaser.',
  })),
  ...dynamicImport(slash(`^(node:|(${nodeBuiltins.join('|')})(/|$))`)).map((selector) => ({
    selector,
    message: 'The engine and contracts must not use Node APIs.',
  })),
];

const browserGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'requestAnimationFrame',
  'performance',
  'process',
];
const nondeterministicGlobals = [
  'Date',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'crypto',
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'test-results/**',
      'playwright-report/**',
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
      'no-restricted-syntax': ['error', ...crossPackageSyntax],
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
            nodeBuiltinImports,
          ],
        },
      ],
      'no-restricted-syntax': ['error', ...pureSyntax],
      'no-restricted-globals': ['error', ...browserGlobals],
    },
  },
  {
    // Determinism (04 B, C-17) for production code: no clocks, timers or randomness.
    // Tests may use these values (e.g. to prove canonicalJson rejects a Date).
    files: ['packages/game-engine/src/**/*.ts', 'packages/game-contracts/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...browserGlobals, ...nondeterministicGlobals],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded gameplay PRNG (02 R10).' },
      ],
      'no-restricted-syntax': [
        'error',
        ...pureSyntax,
        // Math only as Math.<member>: aliasing or computed access could reach Math.random.
        {
          selector:
            "Identifier[name='Math']:not(MemberExpression[computed=false] > Identifier.object)",
          message:
            'Use Math only as Math.<member>; randomness must come from the seeded gameplay PRNG.',
        },
      ],
    },
  },
);
