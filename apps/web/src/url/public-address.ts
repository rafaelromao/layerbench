import type { PublishedCatalog } from '@layerbench/core';
import type { AppRouter } from '../router.js';
import type { RawSearch } from './params.js';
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
 * (`decideShare`: the same decision, so the two never disagree), and the ordinary long address for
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
  const decision = location.hash
    ? null
    : decideShare(
        {
          route: route === '/analyze' ? 'analyze' : 'compare',
          search: location.search as RawSearch,
        },
        catalog,
      );
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const alias = decision?.kind === 'public' ? `${base}${new URL(decision.url).pathname}` : null;
  const wanted = alias !== null && !held ? alias : long;
  const current = port.current();
  if (sameAddress(current, wanted)) return null;
  const ours = sameAddress(current, long) || (alias !== null && sameAddress(current, alias));
  if (!ours) return null;
  port.replace(wanted, router.history);
  return wanted;
}
