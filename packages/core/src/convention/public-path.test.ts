import { describe, expect, it } from 'vitest';
import { BUNDLED_IDS } from '../layouts/bundled-ids.js';
import {
  type PublicRef,
  parsePublicPath,
  publicComparePath,
  publicLayoutPath,
  publishedComparePath,
  publishedLayoutPath,
} from './public-path.js';

const bundled = (id: string): PublicRef => ({ kind: 'bundled', id });
const community = (id: string): PublicRef => ({ kind: 'community', id });

describe('public paths', () => {
  it('writes and reads a layout and a comparison, in order', () => {
    expect(publicLayoutPath(bundled('magic-romak'))).toBe('/layout/magic-romak/');
    expect(publicLayoutPath(community('my-board'))).toBe('/layout/community:my-board/');
    expect(publicComparePath(bundled('magic-romak'), community('x1'))).toBe(
      '/compare/magic-romak/community:x1/',
    );
    expect(parsePublicPath('/compare/graphite/magic-romak/')).toEqual({
      route: 'compare',
      a: bundled('graphite'),
      b: bundled('magic-romak'),
    });
    expect(parsePublicPath('/compare/graphite/graphite')).toEqual({
      route: 'compare',
      a: bundled('graphite'),
      b: bundled('graphite'),
    });
  });

  it('accepts the slashless form', () => {
    expect(parsePublicPath('/layout/community:abc')).toEqual({
      route: 'layout',
      ref: community('abc'),
    });
  });

  it('round-trips every path it writes', () => {
    for (const ref of [bundled('qwerty'), community('qwerty')]) {
      const path = publicLayoutPath(ref);
      expect(path && parsePublicPath(path)).toEqual({ route: 'layout', ref });
    }
  });

  it.each([
    '/',
    '/layout',
    '/layout/',
    '/layout/a/b',
    '/compare/a',
    '/compare/a/b/c',
    '/compare//b',
    '//layout/a',
    '/layout//',
    '/layout/..',
    '/layout/.',
    '/layout/a/../b',
    '/layout/%2e%2e',
    '/layout/community%3Aabc',
    '/layout/a%2Fb',
    '/layout/community:',
    '/layout/community:community:a',
    '/layout/index',
    '/layout/a b',
    '/layout/a\\b',
    '/analyze',
    '/compare',
    '/layout/a.html',
    'layout/a',
    `/layout/${'a'.repeat(65)}`,
  ])('refuses %s', (path) => {
    expect(parsePublicPath(path)).toBeNull();
  });

  it('gives every document id a path, mixed case, underscores and dashes included', () => {
    for (const id of ['item-Ab_3x', 'item--x', 'a_b', 'Magic-Romak', '-a', 'a-']) {
      const path = publicLayoutPath(community(id));
      expect(path, id).toBe(`/layout/community:${id}/`);
      expect(parsePublicPath(path as string)).toEqual({ route: 'layout', ref: community(id) });
    }
    expect(parsePublicPath('/layout/community:A')).toEqual({
      route: 'layout',
      ref: community('A'),
    });
  });

  it('gives no path to an id that has no public form', () => {
    expect(publicLayoutPath(bundled('bad.id'))).toBeNull();
    expect(publicComparePath(bundled('ok'), community('../x'))).toBeNull();
  });
});

describe('published catalog', () => {
  const catalog = {
    layouts: ['magic-romak', 'community:a'],
    compares: ['magic-romak/community:a'],
  };

  it('yields a path only for a page that is listed', () => {
    expect(publishedLayoutPath(catalog, bundled('magic-romak'))).toBe('/layout/magic-romak/');
    expect(publishedLayoutPath(catalog, bundled('qwerty'))).toBeNull();
    expect(publishedComparePath(catalog, bundled('magic-romak'), community('a'))).toBe(
      '/compare/magic-romak/community:a/',
    );
    expect(publishedComparePath(catalog, community('a'), bundled('magic-romak'))).toBeNull();
  });

  it('yields nothing without a catalog', () => {
    expect(publishedLayoutPath(null, bundled('magic-romak'))).toBeNull();
    expect(publishedComparePath(undefined, bundled('a'), bundled('b'))).toBeNull();
  });
});

describe('bundled layouts', () => {
  it('every bundled id has a public path', () => {
    for (const id of BUNDLED_IDS) expect(publicLayoutPath(bundled(id)), id).not.toBeNull();
  });
});
