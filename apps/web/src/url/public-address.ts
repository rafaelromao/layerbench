import type { PublishedCatalog } from '@layerbench/core';
import type { AppRouter } from '../router.js';
import { DEFAULT_PARAMS, type RawSearch } from './params.js';
import { isPublicRef, type ShareTarget } from './share-contract.js';
import { decideShare } from './share-decision.js';

/** The address the browser shows, read and replaced in place; the one seam to `window`. */
export interface AddressPort {
  current(): string;
  replace(href: string, history: { _ignoreSubscribers?: boolean }): void;
}

export const browserAddress: AddressPort = {
  current: () => `${window.location.pathname}${window.location.search}${window.location.hash}`,
  // The router's own state is kept: it never hears of this, so nothing is navigated, remounted or
  // added to the history. A reload or a Back to it opens the public path, which the router knows.
  // The router's browser history patches `replaceState` and re-reads the location after it, which
  // would route the public path and loop; its own `flush` stops that the same way.
  replace: (href, history) => {
    const before = history._ignoreSubscribers;
    history._ignoreSubscribers = true;
    try {
      window.history.replaceState(window.history.state, '', href);
    } finally {
      history._ignoreSubscribers = before;
    }
  },
};

const trim = (path: string) => (path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path);

const VIEW_KEYS = new Set(['layout', 'b', 'layer', 'layerA', 'layerB']);

/**
 * The public page the address may show, for the view the router holds: unlike a share, which carries
 * layouts and layers only, an address is also the view's own state, so it names a public page only
 * while every setting is what a bare public page opens with. A reload must open what is on screen.
 */
function publicAddress(
  route: 'analyze' | 'compare',
  search: RawSearch,
  catalog: PublishedCatalog | null,
): string | null {
  const settings = Object.entries(search).filter(
    ([key, value]) => value !== undefined && !VIEW_KEYS.has(key),
  );
  if (!settings.every(([key, value]) => key === 'corpus' && value === DEFAULT_PARAMS.corpus))
    return null;
  if (['layer', 'layerA', 'layerB'].some((key) => (search[key] ?? '0') !== '0')) return null;
  const { layout, b } = search;
  if (layout === undefined || !isPublicRef(layout)) return null;
  let target: ShareTarget = { route: 'analyze', a: { ref: layout, layer: 0 } };
  if (route === 'compare') {
    if (b === undefined || !isPublicRef(b)) return null;
    target = { route, a: target.a, b: { ref: b, layer: 0 } };
  }
  const decision = decideShare(target, catalog);
  return decision.kind === 'public' ? decision.url : null;
}

/** Whether two addresses are the same page, the query in any order: the router writes it sorted. */
function sameAddress(a: string, b: string): boolean {
  const canonical = (href: string) => {
    const url = new URL(href, 'https://address.invalid');
    url.searchParams.sort();
    return `${trim(url.pathname)}${url.search}${url.hash}`;
  };
  return canonical(a) === canonical(b);
}

/**
 * Show the readable public path for an Analyze or Compare view the Share button would share by one
 * (`decideShare`, once the view is at the defaults a bare public page opens with), and the ordinary long address for
 * every other. Only the two addresses this view can have are ever replaced, its long one and its
 * public one: whatever else is there, an OAuth callback's parameters or a fragment of someone
 * else's, is left alone. Nothing here navigates, so no history entry is added and nothing remounts.
 * Returns the address now shown, or null when nothing was replaced.
 */
export function syncPublicAddress(opts: {
  router: AppRouter;
  catalog: PublishedCatalog | null;
  /** An unsaved edit is in the editor: the link will change, so the public path must not stay. */
  held: boolean;
  port?: AddressPort;
}): string | null {
  const { router, catalog, held, port = browserAddress } = opts;
  const state = router.state;
  if (state.status !== 'idle') return null;
  const location = state.location;
  const route = trim(location.pathname);
  if (route !== '/analyze' && route !== '/compare') return null;
  const long = router.buildLocation({
    to: route,
    search: location.search as never,
    ...(location.hash ? { hash: location.hash } : {}),
  } as never).publicHref;
  const url = location.hash
    ? null
    : publicAddress(
        route === '/analyze' ? 'analyze' : 'compare',
        location.search as RawSearch,
        catalog,
      );
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const alias = url !== null ? `${base}${new URL(url).pathname}` : null;
  const wanted = alias !== null && !held ? alias : long;
  const current = port.current();
  if (sameAddress(current, wanted)) return null;
  const ours = sameAddress(current, long) || (alias !== null && sameAddress(current, alias));
  if (!ours) return null;
  port.replace(wanted, router.history);
  return wanted;
}
