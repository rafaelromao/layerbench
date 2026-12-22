import { type CompiledLayout, compileLayout, type Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { qwertyAsWritten } from '../../test/qwerty.js';
import {
  bundledSources,
  communitySources,
  compileCustom,
  listKey,
  rankedLayouts,
  readFailure,
} from './listing.js';

/** A small layout of the test's own: Qwerty's letters, under the name given. */
const own = (name: string, extra: Partial<Layout> = {}): Layout => ({
  ...qwertyAsWritten(),
  name,
  ...extra,
});
/** A layout that parses but will not compile: its board is none the app has. */
const broken = (name: string, extra: Partial<Layout> = {}): Layout =>
  own(name, { geometry: { preset: 'no-such-board' }, ...extra });
/** Why `broken` will not compile, as the compiler says it. */
const brokenWhy = (() => {
  try {
    compileLayout(broken('Broken'));
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('a layout on no board compiled');
})();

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

describe('the layouts the list starts from', () => {
  it('keeps each bundled layout under its id, or its name where it has none, compiled', () => {
    const { id: _id, ...unnamedLayout } = own('No id');
    const [named, unnamed] = bundledSources([own('Mine', { id: 'mine' }), unnamedLayout]);
    expect(named.id).toBe('mine');
    expect(unnamed.id).toBe('No id');
    expect(named.compiled.layout.name).toBe('Mine');
  });

  it('leaves out a community layout that will not compile, and keeps the others in order', () => {
    const sources = communitySources([
      own('First', { id: 'first' }),
      broken('Broken', { id: 'broken' }),
      own('Last', { id: 'last' }),
    ]);
    expect(sources.map((s) => s.id)).toEqual(['first', 'last']);
  });

  it('compiles each custom layout read, and says why one will not compile', () => {
    const { compiled, failed } = compileCustom(
      new Map([
        ['good', own('Good')],
        ['bad', broken('Bad')],
      ]),
    );
    expect([...compiled.keys()]).toEqual(['good']);
    expect([...failed]).toEqual([['bad', `It cannot be read: ${brokenWhy}`]]);
  });

  it('says why a custom document would not open: not loaded, or not readable', () => {
    expect(readFailure({ why: 'offline', unreachable: true })).toBe(
      'It could not be loaded: offline',
    );
    expect(readFailure({ why: 'not a layout' })).toBe('It cannot be read: not a layout');
  });
});

describe('the layouts as they are ranked', () => {
  it('keys what `typed` gives for each layout, typing each once', () => {
    const [bundled] = bundledSources([own('Mine', { id: 'same' })]);
    const [community] = communitySources([own('Theirs', { id: 'same' })]);
    const custom = compileCustom(new Map([['same', own('Saved')]])).compiled;
    const typedFrom = new Map<CompiledLayout, CompiledLayout>();
    const typed = (compiled: CompiledLayout) => {
      expect(typedFrom.has(compiled)).toBe(false);
      const fresh = { ...compiled };
      typedFrom.set(compiled, fresh);
      return fresh;
    };

    const ranked = rankedLayouts([bundled], [community], custom, typed);

    expect([...ranked.keys()]).toEqual(['b:same', 'm:same', 'c:same']);
    expect(ranked.get('b:same')).toBe(typedFrom.get(bundled.compiled));
    expect(ranked.get('m:same')).toBe(typedFrom.get(community.compiled));
    expect(ranked.get('c:same')).toBe(typedFrom.get(custom.get('same') as CompiledLayout));
    expect(typedFrom.size).toBe(3);
  });
});
