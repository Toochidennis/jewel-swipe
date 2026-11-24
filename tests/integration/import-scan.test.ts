import { describe, expect, it } from 'vitest';
import { findViolations } from './import-scan';

const pure = { pure: true };
const web = { pure: false };

describe('import scanner', () => {
  it.each([
    ["import * as Phaser from 'phaser';", 'phaser'],
    ["import 'phaser/src/core';", 'phaser'],
    ["const p = await import('phaser');", 'phaser'],
    ["const p = require('phaser');", 'phaser'],
    ["import { randomUUID } from 'crypto';", 'node builtin'],
    ["import { EventEmitter } from 'node:events';", 'node builtin'],
    ["import { inspect } from 'util';", 'node builtin'],
    ["const fs = await import('node:fs');", 'node builtin'],
    ["const fs = require('fs/promises');", 'node builtin'],
    ['const w = window.innerWidth;', 'browser global'],
    ["document.getElementById('x');", 'browser global'],
    ['requestAnimationFrame(tick);', 'browser global'],
  ])('flags %s in pure packages', (source, kind) => {
    expect(findViolations(source, pure).map((v) => v.kind)).toContain(kind);
  });

  it.each([
    "import { x } from '../../packages/game-engine/src/index';",
    "import { x } from '../../../packages/game-contracts/src';",
    "const m = await import('../../packages/game-engine/src/index');",
    "const m = require('../../apps/web/src/main');",
  ])('flags cross-workspace relative import %s in any workspace', (source) => {
    expect(findViolations(source, web).map((v) => v.kind)).toContain('cross-workspace path');
    expect(findViolations(source, pure).map((v) => v.kind)).toContain('cross-workspace path');
  });

  it.each([
    'const m = await import(`../../packages/game-contracts/src/index`);',
    'const m = await import(`./scenes/${name}`);',
    'const m = await import(specifier);',
    'const m = require(`fs`);',
    "const m = require('./a' + name);",
  ])('flags non-literal dynamic specifier %s in any workspace', (source) => {
    expect(findViolations(source, web).map((v) => v.kind)).toContain('non-literal specifier');
    expect(findViolations(source, pure).map((v) => v.kind)).toContain('non-literal specifier');
  });

  it.each([
    'export const label = "window";',
    "export const hint = 'use document mode';",
    "// import { readFileSync } from 'fs';",
    "/* const p = await import('phaser'); */",
    '/** Renders to the window, via the web app. */',
  ])('ignores strings and comments: %s', (source) => {
    expect(findViolations(source, pure)).toEqual([]);
  });

  it.each([
    "import { getEngineInfo } from '@prismline/game-engine';",
    "import type { EngineEvent } from '@prismline/game-contracts';",
    "import { helper } from './helper';",
    "import { helper } from '../internal/helper';",
    'const windowSize = 3; // a name containing "window" is fine',
  ])('allows %s in pure packages', (source) => {
    expect(findViolations(source, pure)).toEqual([]);
  });

  it.each([
    'const now = Date.now();',
    'const d = new Date();',
    'const r = Math.random();',
    'setTimeout(tick, 10);',
    'setInterval(tick, 10);',
    'setImmediate(tick);',
    'queueMicrotask(tick);',
    'const id = crypto.randomUUID();',
  ])('flags nondeterministic API %s in pure packages (C-17, 04 B)', (source) => {
    expect(findViolations(source, pure).map((v) => v.kind)).toContain('nondeterministic API');
  });

  it.each([
    'const math = Math; export const draw = () => math.random();',
    "const r = Math['random']();",
  ])('flags Math used other than as a direct member access %s (Codex C1-02)', (source) => {
    expect(findViolations(source, pure).map((v) => v.kind)).toContain('nondeterministic API');
  });

  it.each([
    'export const metadata = { Date: 1 };',
    'const lo = Math.min(1, 2) + Math.floor(3.5);',
    'type T = { Date: number }; const v: T = { Date: 2 };',
  ])('does not flag property keys or deterministic Math members: %s (Codex C1-01)', (source) => {
    expect(findViolations(source, pure)).toEqual([]);
  });

  it.each([
    'const updatedAt = 3; // Date.now() is not allowed here',
    'export const label = "Math.random";',
    'const mathRandom = 1; const dateOfBirth = 2;',
  ])('does not flag look-alikes in strings, comments or identifiers: %s', (source) => {
    expect(findViolations(source, pure)).toEqual([]);
  });

  it('allows Phaser and browser globals in the web app', () => {
    expect(findViolations("import * as Phaser from 'phaser';\nwindow.focus();", web)).toEqual([]);
  });
});
