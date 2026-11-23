import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canonicalJson, ContractError } from '../src/index';

describe('canonicalJson', () => {
  it('sorts object keys, keeps array order and emits no whitespace', () => {
    expect(canonicalJson({ b: [3, 1], a: { d: null, c: true } })).toBe(
      '{"a":{"c":true,"d":null},"b":[3,1]}',
    );
  });

  it('serializes scalars', () => {
    expect(canonicalJson(false)).toBe('false');
    expect(canonicalJson('é"\n')).toBe('"é\\"\\n"');
    expect(canonicalJson(-0)).toBe('0');
    expect(canonicalJson(-42)).toBe('-42');
  });

  it.each([
    ['a fraction', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['an unsafe integer', 2 ** 53],
    ['undefined', undefined],
    ['a function', () => 1],
    ['a bigint', 1n],
    ['undefined inside an object', { a: undefined }],
    ['a fraction inside an array', [1, 0.5]],
  ])('rejects %s', (_, value) => {
    expect(() => canonicalJson(value)).toThrow(ContractError);
  });

  it('is independent of key insertion order (property)', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string(), fc.integer()), (dict) => {
        const reversed = Object.fromEntries(Object.entries(dict).reverse());
        expect(canonicalJson(reversed)).toBe(canonicalJson(dict));
      }),
    );
  });

  it('round-trips through JSON.parse for integer-only JSON values (property)', () => {
    const json = fc.letrec((tie) => ({
      value: fc.oneof(
        { depthSize: 'small' },
        fc.constant(null),
        fc.boolean(),
        fc.integer(),
        fc.string(),
        fc.array(tie('value')),
        fc.dictionary(fc.string(), tie('value')),
      ),
    })).value;
    fc.assert(
      fc.property(json, (value) => {
        const text = canonicalJson(value);
        expect(canonicalJson(JSON.parse(text))).toBe(text);
      }),
    );
  });
});
