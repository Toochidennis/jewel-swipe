import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitNumber, formatScore, showNumber } from '../src/ui/settings-panel';

function box(room: number, perChar: number) {
  const node = {
    textContent: '',
    style: { fontSize: '' },
    parentElement: { clientWidth: room },
    get scrollWidth() {
      return node.textContent.length * perChar;
    },
  };
  return node;
}

describe('scores always fit their box', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reads in full below a million, compactly above', () => {
    expect(formatScore(987_654)).toBe((987_654).toLocaleString());
    const compact = (value: number, digits: number) =>
      new Intl.NumberFormat(undefined, {
        notation: 'compact',
        maximumFractionDigits: digits,
      }).format(value);
    expect(formatScore(1_234_567)).toBe(compact(1_234_567, 2));
    expect(formatScore(98_765_432)).toBe(compact(98_765_432, 1));
    expect(formatScore(98_765_432).length).toBeLessThan(8);
  });
  it('shrinks a total that would spill, and leaves one that fits alone', () => {
    vi.stubGlobal('getComputedStyle', () => ({ fontSize: '30px' }));
    const tight = box(70, 15);
    showNumber(tight as unknown as HTMLElement, 999_999);
    // "999,999" is 105px wide in a 70px box: 30px * 70/105 = 20px.
    expect(tight.style.fontSize).toBe('20px');
    const roomy = box(200, 15);
    showNumber(roomy as unknown as HTMLElement, 999_999);
    expect(roomy.style.fontSize).toBe('');
    // A box not laid out yet (no width) is left alone.
    const hidden = box(0, 15);
    hidden.textContent = '123';
    fitNumber(hidden as unknown as HTMLElement);
    expect(hidden.style.fontSize).toBe('');
  });
});
