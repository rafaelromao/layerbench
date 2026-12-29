import type { useNavigate } from '@tanstack/react-router';
import { addressTooLong } from './address-budget.js';
import type { RawSearch } from './params.js';

/** The routes whose address has a budget (`addressTooLong`): those a link opens with settings. */
export type BudgetedRoute = 'analyze' | 'compare' | 'library';

/** The router's `navigate`, as `useNavigate` gives it. */
export type Navigate = (opts: Parameters<ReturnType<typeof useNavigate>>[0]) => unknown;

/**
 * How a search is written: in place of the address's own history entry, or on a new one (the
 * default); with the page scrolled to its top (the default) or left where it is; and what to say
 * when the address would be too long, which the caller words.
 */
export interface SearchWrite {
  replace?: boolean;
  resetScroll?: boolean;
  refused?: () => void;
}

/** Whether the address of `route` with `search` is one the browser and the static host would open. */
function fits(route: BudgetedRoute, search: RawSearch): boolean {
  return !addressTooLong(route, search, window.location.origin);
}

/**
 * Hand a search to the router for a route given as a parameter. Every route reads its search as a
 * `RawSearch` (`router.tsx`), and where a call names its route the router types the search with no
 * cast; here the route ties the search to no one route, so it is cast: the app's one cast of a
 * search outside the link port. Only the options given are passed on.
 */
function go(
  navigate: Navigate,
  route: BudgetedRoute,
  search: RawSearch | ((previous: RawSearch) => RawSearch),
  { refused: _refused, ...options }: SearchWrite,
): unknown {
  return navigate({ to: `/${route}`, search: search as never, ...options });
}

/**
 * Write `next` as `route`'s search, and answer whether it was. Where the address would be too long,
 * `refused` is told and nothing navigates. The answer comes at once: the navigation is not waited
 * for.
 */
export function writeSearch(
  navigate: Navigate,
  route: BudgetedRoute,
  next: RawSearch,
  opts: SearchWrite = {},
): boolean {
  if (!fits(route, next)) {
    opts.refused?.();
    return false;
  }
  void go(navigate, route, next, opts);
  return true;
}

/**
 * Write `update` of the search the router holds when it applies it, so that nothing written to the
 * address meanwhile is undone. Where that would make the address too long, `refused` is told as it
 * is applied and the router keeps the search it holds: a navigation still happens, to the same
 * address. The router may apply it more than once; the answer, once the navigation has settled, is
 * whether the last application was written.
 */
export async function updateSearch(
  navigate: Navigate,
  route: BudgetedRoute,
  update: (previous: RawSearch) => RawSearch,
  opts: SearchWrite = {},
): Promise<boolean> {
  let written = false;
  await go(
    navigate,
    route,
    (previous) => {
      written = false;
      const next = update(previous);
      if (!fits(route, next)) {
        opts.refused?.();
        return previous;
      }
      written = true;
      return next;
    },
    opts,
  );
  return written;
}
