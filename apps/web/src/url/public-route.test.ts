import { describe, expect, it } from 'vitest';
import {
  comparePath,
  comparisonImageKey,
  layoutPath,
  parsePublicPath,
  publicEntrySearch,
  publicSegment,
  readPublicSegment,
} from './public-route.js';

describe('public layout IDs', () => {
  it('round-trips bundled and community IDs without confusing separators', () => {
    for (const id of ['magic-romak', 'community:night-owl', 'a--b']) {
      expect(readPublicSegment(publicSegment(id))).toBe(id);
    }
    expect(publicSegment('community:night-owl')).not.toBe(publicSegment('night-owl'));
  });

  it('rejects malformed, noncanonical and unsafe segments', () => {
    for (const segment of ['..', '%2F', '%', 'community%3A..', 'community%3anight', 'index']) {
      expect(readPublicSegment(segment)).toBeNull();
    }
  });

  it('uses one unambiguous image key for both comparison orders', () => {
    expect(comparisonImageKey('a--b', 'c')).toBe(comparisonImageKey('c', 'a--b'));
    expect(comparisonImageKey('a--b', 'c')).not.toBe(comparisonImageKey('a', 'b--c'));
  });

  it('parses only the exact public path shapes, in order, with or without the slash', () => {
    expect(parsePublicPath('/layout/magic-romak/')).toEqual({ kind: 'layout', id: 'magic-romak' });
    expect(parsePublicPath('/layout/magic-romak')).toEqual({ kind: 'layout', id: 'magic-romak' });
    expect(parsePublicPath(comparePath('b', 'community:a'))).toEqual({
      kind: 'compare',
      a: 'b',
      b: 'community:a',
    });
    expect(parsePublicPath(layoutPath('community:a'))).toEqual({
      kind: 'layout',
      id: 'community:a',
    });
    for (const bad of [
      '/layout/',
      '/layout/a/b/',
      '/compare/a/',
      '/compare/a/b/c/',
      '/layout/../x/',
      '/analyze',
      '/layout//',
      '//layout/a/',
      '/guide/layout/a/',
    ]) {
      expect(parsePublicPath(bad)).toBeNull();
    }
  });

  it('opens the interactive views with default settings', () => {
    expect(publicEntrySearch({ kind: 'layout', id: 'community:a' })).toEqual({
      pathname: '/analyze',
      search: '?layout=community%3Aa',
    });
    expect(publicEntrySearch({ kind: 'compare', a: 'x', b: 'x' })).toEqual({
      pathname: '/compare',
      search: '?layout=x&b=x',
    });
  });
});
