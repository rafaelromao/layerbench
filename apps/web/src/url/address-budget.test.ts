import { describe, expect, it } from 'vitest';
import { addressTooLong } from './address-budget.js';

const ORIGIN = 'https://layerbench.github.io';

describe('whether an address would be too long to open', () => {
  it('accepts an ordinary view, and a big layout, which travels after the #', () => {
    expect(addressTooLong('analyze', { layout: 'romak', corpus: 'en-general' }, ORIGIN)).toBe(
      false,
    );
    expect(addressTooLong('analyze', { layout: `inline:${'a'.repeat(500_000)}` }, ORIGIN)).toBe(
      false,
    );
  });

  it('refuses a request line the static host would turn away, before the app could load', () => {
    expect(addressTooLong('analyze', { layout: 'romak', off: 'x'.repeat(8_000) }, ORIGIN)).toBe(
      true,
    );
    expect(addressTooLong('library', { sample: '1', rules: 'x'.repeat(7_950) }, ORIGIN)).toBe(true);
  });

  it('refuses an address the browser itself would not open', () => {
    expect(addressTooLong('compare', { layout: `inline:${'a'.repeat(2_100_000)}` }, ORIGIN)).toBe(
      true,
    );
    expect(
      addressTooLong(
        'compare',
        { layout: `inline:${'a'.repeat(1_000_000)}`, b: `inline:${'b'.repeat(1_100_000)}` },
        ORIGIN,
      ),
    ).toBe(true);
  });
});
