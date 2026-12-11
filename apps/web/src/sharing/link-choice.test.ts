import { describe, expect, it } from 'vitest';
import type { ShareOffer } from '../url/share-offer.js';
import { chooseLink, freezeLink, MAX_PORTABLE_LINK_CHARS } from './link-choice.js';

const SITE = 'https://layerbench.example/';

/** An offer for a path, as `captureShareOffer` makes one: its long link is the site's address for it. */
function offer(path: string, decision: ShareOffer['decision']): ShareOffer {
  return { path, link: `${SITE}${path.slice(1)}`, decision };
}

const publicOffer = offer('/analyze?layout=qwerty&share=1', {
  kind: 'public',
  url: 'https://layerbench.github.io/layerbench/layouts/qwerty/',
});
const layerOffer = offer('/analyze?layer=1&layout=qwerty&share=1', {
  kind: 'long',
  reason: 'layer',
});
const customOffer = offer('/analyze?share=1#layout=inline%3AAAAA', {
  kind: 'long',
  reason: 'custom',
});

describe('the link an image prints', () => {
  it('is the public alias first: free, with no account, and what a made link never replaces', () => {
    expect(chooseLink(publicOffer, 'https://layerbench.example/?share=abc')).toEqual({
      kind: 'address',
      url: 'https://layerbench.github.io/layerbench/layouts/qwerty/',
      via: 'public',
    });
  });

  it('is the short link already made for the exact target, before the portable one', () => {
    expect(chooseLink(layerOffer, 'https://layerbench.example/?share=abc')).toEqual({
      kind: 'address',
      url: 'https://layerbench.example/?share=abc',
      via: 'short',
    });
  });

  it('falls back to the portable link where no public page is ready: nothing is published for it', () => {
    expect(chooseLink(layerOffer, null)).toEqual({
      kind: 'address',
      url: `${SITE}analyze?layer=1&layout=qwerty&share=1`,
      via: 'portable',
    });
  });

  it('needs a short link for a layout that only a stored link can carry', () => {
    expect(chooseLink(customOffer, null)).toEqual({ kind: 'publish' });
  });

  it('does not print a portable link too long to be read on the card', () => {
    const long = offer(`/analyze?layer=1&layout=${'x'.repeat(MAX_PORTABLE_LINK_CHARS)}&share=1`, {
      kind: 'long',
      reason: 'layer',
    });
    expect(chooseLink(long, null)).toEqual({ kind: 'publish' });
  });

  it('prints a portable link at the bound, whole', () => {
    const base = offer('/analyze?layer=1&layout=&share=1', { kind: 'long', reason: 'layer' });
    const room = MAX_PORTABLE_LINK_CHARS - base.link.length;
    const fits = offer(`/analyze?layer=1&layout=${'x'.repeat(room)}&share=1`, {
      kind: 'long',
      reason: 'layer',
    });
    expect(fits.link.length).toBe(MAX_PORTABLE_LINK_CHARS);
    expect(chooseLink(fits, null)).toMatchObject({ kind: 'address', via: 'portable' });
  });
});

describe('freezing the link of an image', () => {
  it('asks for the offer at once, not when the result is read', () => {
    let asked = 0;
    const frozen = freezeLink(async () => {
      asked++;
      return layerOffer;
    });
    expect(asked).toBe(1);
    return expect(frozen).resolves.toEqual({ offer: layerOffer });
  });

  it('says the view changed where the offer is gone', async () => {
    const frozen = await freezeLink(async () => null);
    expect(frozen).toEqual({ reason: 'The view changed while the image was prepared.' });
  });

  it('never rejects: a layout that cannot be shared is a reason, whether it throws or rejects', async () => {
    expect(
      await freezeLink(async () => {
        throw new Error('This layout cannot be shared.');
      }),
    ).toEqual({ reason: 'This layout cannot be shared.' });
    expect(
      await freezeLink(() => {
        throw new Error('Wait for both layouts to finish loading before sharing.');
      }),
    ).toEqual({ reason: 'Wait for both layouts to finish loading before sharing.' });
  });
});
