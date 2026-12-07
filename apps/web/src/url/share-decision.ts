import {
  bundledLayout,
  type PublicRef,
  type PublishedCatalog,
  publishedComparePath,
  publishedLayoutPath,
} from '@layerbench/core';
import { communityId } from '../community/ref.js';
import { DEFAULT_PARAMS, type RawSearch } from './params.js';

/** Where the static, specific-preview pages of public layouts and comparisons are served. */
export const PUBLIC_ORIGIN = 'https://layerbench.github.io';

/**
 * Why a view is not shared by a public address:
 * - `custom`: a layout that is not an unchanged bundled or community one (a custom copy, an unsaved
 *   edit, anything carried as a snapshot), or a custom rule set.
 * - `settings`: a restorable setting, or a selected layer, is not the link default.
 * - `unpublished`: everything qualifies, but the static page is not published yet.
 */
export type SnapshotReason = 'custom' | 'settings' | 'unpublished';

export type ShareDecision =
  | { kind: 'public'; url: string }
  | { kind: 'snapshot'; reason: SnapshotReason };

export interface ShareView {
  /** The search of the portable link: `layout` (and `b` on Compare) are the captured references. */
  search: RawSearch;
  route: 'analyze' | 'compare';
  /** A custom rule set travels as a snapshot, so it is never a public view. */
  rulesSnapshot?: string;
}

/** The public layout a reference names, or null for anything that is not one of them as published. */
export function publicRefOf(ref: string | undefined): PublicRef | null {
  if (ref === undefined) return null;
  const community = communityId(ref);
  if (community !== null) return { kind: 'community', id: community };
  return bundledLayout(ref) ? { kind: 'bundled', id: ref } : null;
}

const VIEW_KEYS = new Set(['layout', 'b', 'share', 'layer', 'layerA', 'layerB']);

/**
 * Whether every restorable setting, and the layer on show, is what a bare public page opens with:
 * the corpus and mix, rule set, case, text class, space, sample, feature switches and heat are all
 * written to a link only when they differ, so anything else in it is a non-default value.
 */
function atLinkDefaults(search: RawSearch): boolean {
  if (['layer', 'layerA', 'layerB'].some((key) => (search[key] ?? '0') !== '0')) return false;
  const settings = Object.entries(search).filter(
    ([key, value]) => value !== undefined && !VIEW_KEYS.has(key),
  );
  return settings.every(([key, value]) => key === 'corpus' && value === DEFAULT_PARAMS.corpus);
}

/**
 * The one decision on how a view is shared, from the opened or edited state alone (never the
 * address bar or a link made earlier): the public address when the view is an unchanged public
 * layout, or two, on every link default, and its static page is published; a snapshot otherwise.
 * The address bar (#220) and the exported image's footer (#218) call this as well, so they agree.
 */
export function decideShare(view: ShareView, catalog: PublishedCatalog | null): ShareDecision {
  const a = publicRefOf(view.search.layout);
  const b = view.route === 'compare' ? publicRefOf(view.search.b) : null;
  if (a === null || (view.route === 'compare' && b === null) || view.rulesSnapshot !== undefined)
    return { kind: 'snapshot', reason: 'custom' };
  if (!atLinkDefaults(view.search)) return { kind: 'snapshot', reason: 'settings' };
  const path =
    view.route === 'compare' && b !== null
      ? publishedComparePath(catalog, a, b)
      : publishedLayoutPath(catalog, a);
  return path === null
    ? { kind: 'snapshot', reason: 'unpublished' }
    : { kind: 'public', url: `${PUBLIC_ORIGIN}${path}` };
}

/** What one press of Share has to offer: the link that reopens the view, and how to share it. */
export interface ShareTarget {
  /** The portable link, which holds the whole view and needs no sign-in or published page. */
  portable: string;
  decision: ShareDecision;
}
