import { afterEach, describe, expect, it, vi } from 'vitest';
import viteConfig from '../../vite.config.js';
import { communityRef } from '../community/ref.js';
import type { ShareTarget } from '../contract/share-contract.js';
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

describe('the origin public addresses are on', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('is the one the build is given, so a link shared on staging opens there', async () => {
    vi.stubEnv('VITE_PUBLIC_ORIGIN', 'https://staging.example.com');
    vi.resetModules();
    const built = await import('./share-decision.js');

    expect(built.decideShare(analyze('qwerty'), catalog)).toEqual({
      kind: 'public',
      url: 'https://staging.example.com/layout/qwerty/',
    });
  });

  it('is refused by the build unless it is an https origin and nothing more', () => {
    const build = (origin: string) => {
      vi.stubEnv('VITE_PUBLIC_ORIGIN', origin);
      return viteConfig({ mode: 'production', command: 'build' });
    };

    expect(() => build('https://staging.example.com')).not.toThrow();
    expect(() => build('')).not.toThrow();
    for (const other of ['http://staging.example.com', 'https://staging.example.com/', 'staging']) {
      expect(() => build(other), other).toThrow(/VITE_PUBLIC_ORIGIN/);
    }
  });
});
