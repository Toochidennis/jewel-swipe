import { builtinModules } from 'node:module';
import { posix } from 'node:path';

export type ViolationKind = 'phaser' | 'node builtin' | 'browser global' | 'cross-workspace path';

export interface Violation {
  readonly kind: ViolationKind;
  readonly detail: string;
}

export interface ScanOptions {
  /** Engine and contracts: no Phaser, Node built-ins or browser globals. */
  readonly pure: boolean;
  /** Repo-relative POSIX path of the file, to resolve relative imports. */
  readonly file?: string;
  /** Repo-relative POSIX path of the file's workspace, e.g. `packages/game-engine`. */
  readonly workspace?: string;
}

const builtins = new Set(builtinModules.flatMap((m) => [m, m.split('/')[0] ?? m]));

const specifierPatterns = [
  /\bfrom\s*['"]([^'"]+)['"]/g, // import ... from 'x', export ... from 'x'
  /\bimport\s*['"]([^'"]+)['"]/g, // import 'x'
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('x')
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // require('x')
];

const browserGlobals =
  /\b(window|document|navigator|localStorage|sessionStorage|requestAnimationFrame|performance)\b/;

function specifiers(source: string): string[] {
  return specifierPatterns.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((m) => m[1] ?? ''),
  );
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function isNodeBuiltin(specifier: string): boolean {
  if (specifier.startsWith('node:')) return true;
  return builtins.has(specifier) || builtins.has(specifier.split('/')[0] ?? specifier);
}

function crossesWorkspace(specifier: string, options: ScanOptions): boolean {
  if (!specifier.startsWith('.')) return false;
  if (/(^|\/)(packages|apps)\//.test(specifier)) return true;
  if (options.file === undefined || options.workspace === undefined) return false;
  const target = posix.normalize(posix.join(posix.dirname(options.file), specifier));
  return target !== options.workspace && !target.startsWith(`${options.workspace}/`);
}

/** Finds architecture violations in one TypeScript source file. */
export function findViolations(source: string, options: ScanOptions): Violation[] {
  const violations: Violation[] = [];
  for (const specifier of specifiers(source)) {
    if (crossesWorkspace(specifier, options)) {
      violations.push({ kind: 'cross-workspace path', detail: specifier });
    }
    if (!options.pure) continue;
    if (specifier === 'phaser' || specifier.startsWith('phaser/')) {
      violations.push({ kind: 'phaser', detail: specifier });
    } else if (isNodeBuiltin(specifier)) {
      violations.push({ kind: 'node builtin', detail: specifier });
    }
  }
  if (options.pure) {
    const match = browserGlobals.exec(stripComments(source));
    if (match) violations.push({ kind: 'browser global', detail: match[1] ?? '' });
  }
  return violations;
}
