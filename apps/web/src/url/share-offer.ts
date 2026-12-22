import type { PublishedCatalog } from '@layerbench/core';
import { encodeShareTarget, type ShareTarget } from '../contract/share-contract.js';
import { decideShare, type ShareDecision } from './share-decision.js';
import { shareLink, verifyShareTarget } from './share-link.js';

/** What one press of Share has to offer: the link that reopens the view, and how to share it. */
export interface ShareOffer {
  /** The target in the one canonical spelling, relative to the site: what a short link stores. */
  path: string;
  /** The long link, which holds the whole share and needs no sign-in or published page. */
  link: string;
  decision: ShareDecision;
}

/**
 * The offer for a captured target. Only a share the recipient's browser would open is offered: a
 * layout that cannot be shared, or one too large to, is said so here, not found out by the reader.
 * Rejects with the reason, in words for the person pressing Share.
 */
export async function captureShareOffer(
  target: ShareTarget,
  catalog: PublishedCatalog | null,
  origin: string = window.location.origin,
  baseUrl?: string,
): Promise<ShareOffer> {
  const path = encodeShareTarget(target);
  const verified = await verifyShareTarget(path);
  if (!verified.ok) throw new Error(verified.error);
  return { path, link: shareLink(path, origin, baseUrl), decision: decideShare(target, catalog) };
}
