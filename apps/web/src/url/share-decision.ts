import {
  type PublicRef,
  type PublishedCatalog,
  publishedComparePath,
  publishedLayoutPath,
} from '@layerbench/core';
import { communityId } from '../community/ref.js';
import { APP_ORIGIN } from '../contract/deployment.js';
import { isInlineRef, type ShareTarget } from '../contract/share-contract.js';

/**
 * Where the static, specific-preview pages of public layouts and comparisons are served: production,
 * unless the build is of a site with a catalog of its own, as staging is (`vite.config.ts` checks it).
 */
export const PUBLIC_ORIGIN = import.meta.env.VITE_PUBLIC_ORIGIN || APP_ORIGIN;

/**
 * Why a share is a long link rather than a public address:
 * - `custom`: a layout that is not an unchanged bundled or community one (a custom copy, an unsaved
 *   edit), which the link has to carry whole.
 * - `layer`: a layer other than the first is selected, which a public page does not open on.
 * - `unpublished`: everything qualifies, but the static page is not published yet.
 */
export type LongLinkReason = 'custom' | 'layer' | 'unpublished';

export type ShareDecision =
  | { kind: 'public'; url: string }
  | { kind: 'long'; reason: LongLinkReason };

/** The public layout a reference names. A reference that is not inline is one: the contract's. */
function publicRefOf(ref: string): PublicRef {
  const community = communityId(ref);
  return community !== null ? { kind: 'community', id: community } : { kind: 'bundled', id: ref };
}

/**
 * The one decision on how a share is made, from the layouts and layers alone, whatever analysis the
 * sender is looking at: the public address when it is an unchanged public layout, or two, on their
 * first layers, and its static page is published; a long link otherwise.
 */
export function decideShare(target: ShareTarget, catalog: PublishedCatalog | null): ShareDecision {
  const sides = target.route === 'analyze' ? [target.a] : [target.a, target.b];
  if (sides.some((side) => isInlineRef(side.ref))) return { kind: 'long', reason: 'custom' };
  if (sides.some((side) => side.layer > 0)) return { kind: 'long', reason: 'layer' };
  const a = publicRefOf(target.a.ref);
  const path =
    target.route === 'compare'
      ? publishedComparePath(catalog, a, publicRefOf(target.b.ref))
      : publishedLayoutPath(catalog, a);
  return path === null
    ? { kind: 'long', reason: 'unpublished' }
    : { kind: 'public', url: `${PUBLIC_ORIGIN}${path}` };
}
