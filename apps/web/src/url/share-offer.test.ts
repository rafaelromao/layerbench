import { bundledLayout, toCanonicalJson } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { encodeInline } from './inline.js';
import { encodeShareTarget, type ShareTarget } from '../contract/share-contract.js';
import { captureShareOffer } from './share-offer.js';

const ORIGIN = 'https://layerbench.github.io';
const catalog = { layouts: ['qwerty'], compares: ['qwerty/qwerty'] };
const inline = async () => `inline:${await encodeInline(bundledLayout('qwerty')!)}`;

describe('what one press of Share has to offer', () => {
  it('is the long link beside the decision, from the target alone', async () => {
    const target: ShareTarget = {
      route: 'compare',
      a: { ref: 'romak', layer: 1 },
      b: { ref: await inline(), layer: 0 },
    };
    const offer = await captureShareOffer(target, catalog, ORIGIN, '/layerbench/');
    expect(offer.path).toBe(encodeShareTarget(target));
    expect(offer.link).toBe(`${ORIGIN}/layerbench${offer.path}`);
    expect(offer.decision).toEqual({ kind: 'long', reason: 'custom' });
  });

  it('keeps its public address for an unchanged public layout', async () => {
    const offer = await captureShareOffer(
      { route: 'analyze', a: { ref: 'qwerty', layer: 0 } },
      catalog,
      ORIGIN,
      '/',
    );
    expect(offer.decision).toEqual({ kind: 'public', url: `${ORIGIN}/layout/qwerty/` });
    expect(offer.link).toBe(`${ORIGIN}/analyze?layout=qwerty&share=1`);
  });

  it('says why a layout cannot be shared, rather than offering a link that would not open', async () => {
    const analyze = (ref: string, layer = 0): ShareTarget => ({
      route: 'analyze',
      a: { ref, layer },
    });
    await expect(captureShareOffer(analyze('custom:mine'), catalog, ORIGIN)).rejects.toThrow(
      /public layouts and layout snapshots/,
    );
    await expect(captureShareOffer(analyze('inline:bogus'), catalog, ORIGIN)).rejects.toThrow(
      /not a layout/,
    );
    await expect(captureShareOffer(analyze('no-such-layout'), catalog, ORIGIN)).rejects.toThrow(
      /no-such-layout/,
    );
    const huge = new TextEncoder().encode(
      JSON.stringify({
        ...(toCanonicalJson(bundledLayout('qwerty')!) as object),
        pad: 'a'.repeat(4e6),
      }),
    );
    const { deflateSync } = await import('node:zlib');
    await expect(
      captureShareOffer(
        analyze(`inline:${deflateSync(huge).toString('base64url')}`),
        catalog,
        ORIGIN,
      ),
    ).rejects.toThrow(/2 MB/);
  });
});
