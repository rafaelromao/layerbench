import { describe, expect, it } from 'vitest';
import { communityRef } from '../community/ref.js';
import type { ShareTarget } from './share-contract.js';
import { decideShare } from './share-decision.js';

const catalog = {
  layouts: ['qwerty', 'community:ada'],
  compares: ['qwerty/community:ada', 'qwerty/qwerty'],
};
const side = (ref: string, layer = 0) => ({ ref, layer });
const analyze = (ref: string, layer = 0): ShareTarget => ({
  route: 'analyze',
  a: side(ref, layer),
});
const compare = (a: string, b: string, layerA = 0, layerB = 0): ShareTarget => ({
  route: 'compare',
  a: side(a, layerA),
  b: side(b, layerB),
});

describe('decideShare', () => {
  it('shares an unchanged bundled layout by its public address', () => {
    expect(decideShare(analyze('qwerty'), catalog)).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/layout/qwerty/',
    });
  });

  it('keeps the community namespace', () => {
    expect(decideShare(analyze(communityRef('ada')), catalog)).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/layout/community:ada/',
    });
  });

  it('shares two public layouts in order, even the same one twice', () => {
    expect(decideShare(compare('qwerty', communityRef('ada')), catalog)).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/compare/qwerty/community:ada/',
    });
    expect(decideShare(compare('qwerty', 'qwerty'), catalog)).toMatchObject({ kind: 'public' });
    expect(decideShare(compare(communityRef('ada'), 'qwerty'), catalog)).toEqual({
      kind: 'long',
      reason: 'unpublished',
    });
  });

  it('needs a long link for a layer other than the first, which a public page would lose', () => {
    expect(decideShare(analyze('qwerty', 1), catalog)).toEqual({ kind: 'long', reason: 'layer' });
    expect(decideShare(compare('qwerty', 'qwerty', 0, 2), catalog)).toEqual({
      kind: 'long',
      reason: 'layer',
    });
    expect(decideShare(compare('qwerty', 'qwerty', 3, 0), catalog)).toEqual({
      kind: 'long',
      reason: 'layer',
    });
  });

  it('needs a long link for a custom copy or an edit, on either side', () => {
    expect(decideShare(analyze('inline:abc'), catalog)).toEqual({ kind: 'long', reason: 'custom' });
    expect(decideShare(compare('qwerty', 'inline:abc'), catalog)).toEqual({
      kind: 'long',
      reason: 'custom',
    });
    expect(decideShare(compare('inline:abc', 'qwerty', 2), catalog)).toEqual({
      kind: 'long',
      reason: 'custom',
    });
  });

  it('never emits a public address for an unpublished page', () => {
    expect(decideShare(analyze('colemak'), catalog)).toEqual({
      kind: 'long',
      reason: 'unpublished',
    });
    expect(decideShare(analyze('qwerty'), null)).toEqual({ kind: 'long', reason: 'unpublished' });
  });
});
