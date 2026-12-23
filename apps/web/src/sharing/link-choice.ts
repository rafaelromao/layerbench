import type { ShareOffer } from '../url/share-offer.js';

/**
 * The longest regular link an image prints. The card sets an address on one line and shrinks it to
 * fit whole, so a long one would be printed too small to read or type: past this, a short link is
 * the way to put it on an image. The public references of a share are all a regular link holds
 * (a layout that is not public lives after a `#`, which makes it long), so this is a bound the
 * real ones sit well under.
 */
export const MAX_REGULAR_LINK_CHARS = 140;

/** How an image gets its link for one offer. */
export type LinkChoice =
  /** There is an address that is free to print: nothing is published for it. */
  | { kind: 'address'; url: string; via: 'public' | 'short' | 'regular' }
  /** Only a stored short link can carry this view, which the person has to choose to make. */
  | { kind: 'publish' };

/**
 * The address an image of `offer` prints, from the cheapest way to the dearest: the public link
 * (free, and follows the public version), the short link already made for the exact target (made in
 * Share or here, never made twice), the regular link where it is short enough, and else a short
 * link to be made on request. `known` is the short link made for `offer.path`, if there is one.
 */
export function chooseLink(offer: ShareOffer, known: string | null): LinkChoice {
  if (offer.decision.kind === 'public')
    return { kind: 'address', url: offer.decision.url, via: 'public' };
  if (known) return { kind: 'address', url: known, via: 'short' };
  if (!offer.path.includes('#') && offer.link.length <= MAX_REGULAR_LINK_CHARS)
    return { kind: 'address', url: offer.link, via: 'regular' };
  return { kind: 'publish' };
}

/** What an image keeps of its link: the offer for the view it shows, or why there is none. */
export type FrozenLink = { offer: ShareOffer } | { reason: string };

/**
 * Ask for the link of an image at the moment the image is made, and keep the answer with it. `make`
 * runs at once, so what it reads is the view the image shows; it settles later, and the dialog
 * reads the answer as it is, never asking again. It never rejects: a view that cannot be shared is
 * a reason, in words for the person exporting.
 */
export function freezeLink(make: () => Promise<ShareOffer | null>): Promise<FrozenLink> {
  let asked: Promise<ShareOffer | null>;
  try {
    asked = make();
  } catch (e) {
    return Promise.resolve({ reason: reasonOf(e) });
  }
  return asked.then(
    (offer): FrozenLink =>
      offer ? { offer } : { reason: 'The view changed while the image was prepared.' },
    (e): FrozenLink => ({ reason: reasonOf(e) }),
  );
}

/** Why a view could not be shared: an error's message, or that alone for anything else thrown. */
export function reasonOf(e: unknown): string {
  return e instanceof Error ? e.message : 'This view cannot be shared.';
}
