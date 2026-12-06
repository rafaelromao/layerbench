import { describe, expect, it } from 'vitest';
import { communityRef } from '../community/ref.js';
import { decideShare } from './share-decision.js';

const catalog = {
  layouts: ['qwerty', 'community:ada'],
  compares: ['qwerty/community:ada', 'qwerty/qwerty'],
};
const analyze = (search: Record<string, string>, rulesSnapshot?: string) =>
  decideShare(
    { route: 'analyze', search: { corpus: 'pt-br-general', ...search }, rulesSnapshot },
    catalog,
  );
const compare = (search: Record<string, string>) =>
  decideShare({ route: 'compare', search: { corpus: 'pt-br-general', ...search } }, catalog);

describe('decideShare', () => {
  it('shares an unchanged bundled layout by its public address', () => {
    expect(analyze({ layout: 'qwerty' })).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/layout/qwerty/',
    });
  });

  it('keeps the community namespace', () => {
    expect(analyze({ layout: communityRef('ada') })).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/layout/community:ada/',
    });
  });

  it('shares two public layouts in order, even the same one twice', () => {
    expect(compare({ layout: 'qwerty', b: communityRef('ada') })).toEqual({
      kind: 'public',
      url: 'https://layerbench.github.io/compare/qwerty/community:ada/',
    });
    expect(compare({ layout: 'qwerty', b: 'qwerty' })).toMatchObject({ kind: 'public' });
    expect(compare({ layout: communityRef('ada'), b: 'qwerty' })).toEqual({
      kind: 'snapshot',
      reason: 'unpublished',
    });
  });

  it.each([
    ['corpus', { corpus: 'en-general' }],
    ['mix', { corpus2: 'en-general', mix: '30' }],
    ['rules', { rules: 'other' }],
    ['case', { case: 'model' }],
    ['text', { text: 'num' }],
    ['space', { space: '1' }],
    ['sample', { sample: '300000' }],
    ['features', { off: 'combos' }],
    ['heat', { heat: 'sfb' }],
    ['layer', { layer: '1' }],
  ])('uses a snapshot for a non-default %s', (_name, extra) => {
    expect(analyze({ layout: 'qwerty', ...extra })).toEqual({
      kind: 'snapshot',
      reason: 'settings',
    });
  });

  it('uses a snapshot for a selected Compare layer', () => {
    expect(compare({ layout: 'qwerty', b: 'qwerty', layerB: '2' })).toMatchObject({
      kind: 'snapshot',
      reason: 'settings',
    });
  });

  it('treats a custom copy, an edit or a custom rule set as custom', () => {
    expect(analyze({ layout: 'inline:abc' })).toEqual({ kind: 'snapshot', reason: 'custom' });
    expect(analyze({ layout: 'custom:mine' })).toEqual({ kind: 'snapshot', reason: 'custom' });
    expect(analyze({ layout: 'qwerty' }, 'snap')).toEqual({ kind: 'snapshot', reason: 'custom' });
    expect(compare({ layout: 'qwerty', b: 'inline:abc' })).toMatchObject({ reason: 'custom' });
  });

  it('never emits a public address for an unpublished page', () => {
    expect(analyze({ layout: 'colemak' })).toEqual({ kind: 'snapshot', reason: 'unpublished' });
    expect(decideShare({ route: 'analyze', search: { layout: 'qwerty' } }, null)).toEqual({
      kind: 'snapshot',
      reason: 'unpublished',
    });
  });
});
