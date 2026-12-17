import { builtinModules } from 'node:module';
import { posix } from 'node:path';

export type ViolationKind =
  | 'phaser'
  | 'node builtin'
  | 'browser global'
  | 'nondeterministic API'
  | 'cross-workspace path'
  | 'non-literal specifier';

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

/**
 * Time, randomness and scheduling: the engine must be deterministic (04 B, C-17).
 * Property keys such as `{ Date: 1 }` are not uses. `Math` is allowed only as
 * `Math.<member>`, so it cannot be aliased or indexed to reach `random`.
 */
const nondeterministic =
  /(?<![\w$.])(Date|setTimeout|setInterval|setImmediate|queueMicrotask)\b(?!\s*:)|\bMath\b(?!\s*\.)|\bMath\s*\.\s*random\b|(?<![\w$.])crypto\s*\./;

const browserGlobals =
  /\b(window|document|navigator|localStorage|sessionStorage|requestAnimationFrame|performance)\b/;

interface Masked {
  /** Comments blanked; strings intact (for reading import specifiers). */
  readonly noComments: string;
  /** Comments and string/template contents blanked (for identifier checks). */
  readonly codeOnly: string;
}

/**
 * Blanks comments, and separately string contents, keeping offsets. A small
 * lexer rather than regexes, so "//" inside a string or a quote inside a comment
 * can't hide code. Regex literals are not special-cased.
 */
function mask(source: string): Masked {
  let noComments = '';
  let codeOnly = '';
  let i = 0;
  const blank = (ch: string) => (ch === '\n' ? '\n' : ' ');
  while (i < source.length) {
    const ch = source[i] ?? '';
    const next = source[i + 1] ?? '';
    if (ch === '/' && (next === '/' || next === '*')) {
      const end =
        next === '/'
          ? (() => {
              const nl = source.indexOf('\n', i);
              return nl === -1 ? source.length : nl;
            })()
          : (() => {
              const close = source.indexOf('*/', i + 2);
              return close === -1 ? source.length : close + 2;
            })();
      const blanked = [...source.slice(i, end)].map(blank).join('');
      noComments += blanked;
      codeOnly += blanked;
      i = end;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== ch) j += source[j] === '\\' ? 2 : 1;
      const end = Math.min(j + 1, source.length);
      const literal = source.slice(i, end);
      noComments += literal;
      codeOnly += ch + [...literal.slice(1, -1)].map(blank).join('') + (end > i + 1 ? ch : '');
      i = end;
    } else {
      noComments += ch;
      codeOnly += ch;
      i += 1;
    }
  }
  return { noComments, codeOnly };
}

const staticPatterns = [
  /\bfrom\s*(['"])([^'"]+)\1/g, // import ... from 'x', export ... from 'x'
  /\bimport\s*(['"])([^'"]+)\1/g, // import 'x'
];
const dynamicCall = /\b(import|require)\s*\(\s*/g;
const quotedLiteral = /^(['"])([^'"\n]*)\1\s*\)/;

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
  const { noComments, codeOnly } = mask(source);
  const violations: Violation[] = [];
  const specifiers = staticPatterns.flatMap((p) =>
    [...noComments.matchAll(p)].map((m) => m[2] ?? ''),
  );

  for (const call of noComments.matchAll(dynamicCall)) {
    const rest = noComments.slice((call.index ?? 0) + call[0].length);
    const literal = quotedLiteral.exec(rest);
    if (literal) {
      specifiers.push(literal[2] ?? '');
    } else {
      // import(`x`), import(name), require('a' + b): can't be checked, so not allowed
      violations.push({ kind: 'non-literal specifier', detail: rest.slice(0, 40) });
    }
  }

  for (const specifier of specifiers) {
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
    const match = browserGlobals.exec(codeOnly);
    if (match) violations.push({ kind: 'browser global', detail: match[1] ?? '' });
    const random = nondeterministic.exec(codeOnly);
    if (random) violations.push({ kind: 'nondeterministic API', detail: random[0] });
  }
  return violations;
}
