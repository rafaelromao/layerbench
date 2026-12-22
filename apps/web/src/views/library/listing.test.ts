import { describe, expect, it } from 'vitest';
import { listKey } from './listing.js';

/**
 * The Library's list, worked out with no page: what it lists, how, what the filters count and what
 * they leave out. Layouts are the test's own, never a bundled layout's keys, which a change may move.
 */

describe('the key a listed layout is scored under', () => {
  it('names where the layout comes from, then its id, as the remembered rankings have it', () => {
    expect(listKey('bundled', 'qwerty')).toBe('b:qwerty');
    expect(listKey('community', 'qwerty')).toBe('m:qwerty');
    expect(listKey('custom', 'qwerty')).toBe('c:qwerty');
  });
});
