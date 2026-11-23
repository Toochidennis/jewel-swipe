import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTRACTS_VERSION } from '@prismline/game-contracts';
import { getEngineInfo } from '@prismline/game-engine';

const root = join(import.meta.dirname, '..', '..');

interface PackageJson {
  name: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(root, path), 'utf8')) as T;
}

function tsFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(join(root, path)).isDirectory()) return tsFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const workspaces = ['apps/web', 'packages/game-engine', 'packages/game-contracts'];
const pureWorkspaces = ['packages/game-engine', 'packages/game-contracts'];

describe('workspace wiring', () => {
  it('resolves workspaces by package name', () => {
    expect(getEngineInfo().contractsVersion).toBe(CONTRACTS_VERSION);
  });

  it('declares every workspace in the root package.json', () => {
    const rootPkg = readJson<{ workspaces: string[] }>('package.json');
    expect(rootPkg.workspaces).toEqual(['apps/*', 'packages/*']);
    for (const ws of workspaces) {
      expect(readJson<PackageJson>(`${ws}/package.json`).name).toMatch(/^@prismline\//);
    }
  });

  it('makes every workspace extend the shared TypeScript configuration', () => {
    for (const ws of workspaces) {
      const tsconfig = readJson<{ extends: string }>(`${ws}/tsconfig.json`);
      expect(tsconfig.extends, ws).toBe('../../tsconfig.base.json');
    }
  });

  it('depends on other workspaces through the workspace protocol only', () => {
    for (const ws of workspaces) {
      const pkg = readJson<PackageJson>(`${ws}/package.json`);
      for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
        if (name.startsWith('@prismline/')) expect(range, `${ws} -> ${name}`).toBe('*');
      }
    }
  });
});

describe('engine and contracts purity', () => {
  it('has no runtime dependencies outside @prismline', () => {
    for (const ws of pureWorkspaces) {
      const deps = Object.keys(readJson<PackageJson>(`${ws}/package.json`).dependencies ?? {});
      expect(
        deps.filter((d) => !d.startsWith('@prismline/')),
        ws,
      ).toEqual([]);
    }
  });

  it('never imports Phaser or uses browser globals in source', () => {
    const forbidden =
      /from\s+['"]phaser|import\(\s*['"]phaser|\b(window|document|navigator|localStorage|requestAnimationFrame)\./;
    for (const ws of pureWorkspaces) {
      for (const file of tsFiles(`${ws}/src`)) {
        const source = readFileSync(join(root, file), 'utf8');
        expect(forbidden.test(source), relative(root, join(root, file))).toBe(false);
      }
    }
  });

  it('compiles without DOM or Node types', () => {
    for (const ws of pureWorkspaces) {
      const tsconfig = readJson<{ compilerOptions?: { lib?: string[]; types?: string[] } }>(
        `${ws}/tsconfig.json`,
      );
      const base = readJson<{ compilerOptions: { lib: string[]; types: string[] } }>(
        'tsconfig.base.json',
      );
      const lib = tsconfig.compilerOptions?.lib ?? base.compilerOptions.lib;
      const types = tsconfig.compilerOptions?.types ?? base.compilerOptions.types;
      expect(
        lib.some((l) => l.toUpperCase().startsWith('DOM')),
        ws,
      ).toBe(false);
      expect(types, ws).toEqual([]);
    }
  });
});
