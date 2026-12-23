import type { IndexEntry } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { baseNow, groupVariants } from './base.js';

const variant = (id: string, name: string, base: string): IndexEntry => ({
  id,
  name,
  base,
  updatedAt: '',
});

/** The layouts there are: one that comes with the app, one of the community's, one of one's own. */
const layouts = {
  bundled: [{ id: 'gust', name: 'Gust' }],
  community: [{ id: 'breeze', name: 'Breeze' }],
  custom: [{ id: 'mine', name: 'Mine' }],
};

describe('the layout a variant is of', () => {
  it.each([
    ['gust', { ref: 'gust', name: 'Gust' }],
    ['community:breeze', { ref: 'community:breeze', name: 'Breeze' }],
    ['custom:mine', { ref: 'custom:mine', name: 'Mine' }],
  ])('is the one listed that %s names', (ref, base) => {
    expect(baseNow(ref, layouts)).toEqual(base);
  });

  it('is the one that comes with the app once a community layout has joined it, under the same id', () => {
    const joined = { ...layouts, bundled: [...layouts.bundled, { id: 'breeze', name: 'Breeze' }] };
    // Read from both for a while: it is the community's until that has it no more.
    expect(baseNow('community:breeze', joined)).toEqual({
      ref: 'community:breeze',
      name: 'Breeze',
    });
    expect(baseNow('community:breeze', { ...joined, community: [] })).toEqual({
      ref: 'breeze',
      name: 'Breeze',
    });
  });

  it.each(['breeze', 'mine', 'community:gust-2', 'community:mine', 'custom:gust', 'custom:breeze'])(
    'is none for %s, whatever else has the id',
    (ref) => {
      expect(baseNow(ref, layouts)).toBeNull();
    },
  );
});

describe('the variants of each layout', () => {
  it('are listed by name under the layout they are of, and those of none listed apart', () => {
    const { of, alone } = groupVariants(
      [
        variant('1', 'Tighter', 'gust'),
        variant('2', 'Looser', 'gust'),
        variant('3', 'Mine, wide', 'custom:mine'),
        variant('4', 'Lost', 'community:gone'),
      ],
      layouts,
    );
    expect([...of].map(([ref, list]) => [ref, list.map((v) => v.name)])).toEqual([
      ['gust', ['Looser', 'Tighter']],
      ['custom:mine', ['Mine, wide']],
    ]);
    expect(alone.map((v) => v.name)).toEqual(['Lost']);
  });
});
