import { parsePublicPath } from '@layerbench/core';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { type ComponentType, lazy, Suspense } from 'react';
import { track } from './analytics/client.js';
import { recordShare } from './analytics/sharing.js';
import { ErrorAlert } from './components/ErrorAlert.js';
import {
  NotFoundScreen,
  PublicLayoutNotFound,
  RouteErrorScreen,
  RouteLoadingScreen,
} from './components/RouteScreens.js';
import { Shell } from './components/Shell.js';
import { inlineInFragment } from './url/fragment.js';
import type { RawSearch } from './url/params.js';
import { resolvePublicRef } from './url/public-layout.js';
import { openedSearch, openShareAddress, verifyShareTarget } from './url/share-link.js';
import { isOAuthCallback, snapshotCode } from './url/snapshot-code.js';
import { LibraryView } from './views/LibraryView.js';

const AnalyzeView = lazy(() =>
  import('./views/AnalyzeView.js').then(({ AnalyzeView }) => ({ default: AnalyzeView })),
);
const CompareView = lazy(() =>
  import('./views/CompareView.js').then(({ CompareView }) => ({ default: CompareView })),
);
const CorpusView = lazy(() =>
  import('./views/CorpusView.js').then(({ CorpusView }) => ({ default: CorpusView })),
);
const GuideView = lazy(() =>
  import('./views/GuideView.js').then(({ GuideView }) => ({ default: GuideView })),
);
const RulesView = lazy(() =>
  import('./views/RulesView.js').then(({ RulesView }) => ({ default: RulesView })),
);

/**
 * Search parameters stay strings from end to end. The router must not coerce them: what a value
 * means is decided by `parseParams` alone.
 */
function parseSearch(searchStr: string): RawSearch {
  const out: RawSearch = {};
  for (const [k, v] of new URLSearchParams(searchStr)) out[k] = v;
  if (new URLSearchParams(searchStr).getAll('share').length > 1) out.share = '!';
  return out;
}

/** Keys are sorted and empty values dropped, so the same state always produces the same link. */
function stringifySearch(search: RawSearch): string {
  const sp = new URLSearchParams();
  for (const key of Object.keys(search).sort()) {
    const value = search[key];
    if (value !== undefined && value !== null && value !== '') sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** Shared root boundary; fallbacks own Shell because they replace the root component. */
export function createAppRootRoute() {
  return createRootRoute({
    component: () => (
      <Shell>
        <Outlet />
      </Shell>
    ),
    errorComponent: RouteErrorScreen,
    notFoundComponent: NotFoundScreen,
  });
}

const rootRoute = createAppRootRoute();

/** The front door is the Library. */
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
  beforeLoad: ({ search, location }) => {
    const oauth = isOAuthCallback(location.searchStr);
    const code = snapshotCode(location.searchStr);
    if (oauth || code.kind === 'absent') throw redirect({ to: '/library', search, replace: true });
    return { snapshotCode: code };
  },
  loader: async ({ context, preload, abortController }) => {
    const code = context.snapshotCode;
    const failed = (status: string) => {
      if (!preload && !abortController.signal.aborted)
        track('operation_failed', {
          operation: 'share',
          category: status === 'invalid' ? 'invalid' : 'unavailable',
        });
      return { status };
    };
    if (code.kind !== 'code' || import.meta.env.VITE_SNAPSHOT_SHARING_ENABLED !== 'true')
      return failed(code.kind === 'invalid' ? 'invalid' : 'unavailable');
    let target: string | undefined;
    try {
      const response = await fetch(
        `${import.meta.env.VITE_AUTH_ORIGIN ?? ''}/api/share/${code.code}`,
        {
          credentials: 'omit',
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.headers.get('Content-Type')?.includes('application/json'))
        return failed('unavailable');
      const body: unknown = await response.json();
      if (
        response.status === 404 &&
        body !== null &&
        typeof body === 'object' &&
        'error' in body &&
        body.error === 'not-found'
      )
        return failed('not-found');
      if (
        response.ok &&
        body !== null &&
        typeof body === 'object' &&
        'target' in body &&
        typeof body.target === 'string'
      )
        target = body.target;
    } catch {
      return failed('unavailable');
    }
    if (!target) return failed('unavailable');
    // A stored target is read by the same contract and checked as a pasted address is.
    const verified = await verifyShareTarget(target);
    if (!verified.ok) return failed('invalid');
    if (!preload && !abortController.signal.aborted) recordShare('share_opened', verified.target);
    throw redirect({
      to: `/${verified.target.route}`,
      search: openedSearch(verified.target),
      replace: true,
    });
  },
  component: () => {
    const { status } = homeRoute.useLoaderData();
    return (
      <section className="lb-route-screen card bg-base-100 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold">
          {status === 'invalid'
            ? 'Invalid share link'
            : status === 'not-found'
              ? 'Share link not found or expired'
              : 'Sharing is temporarily unavailable'}
        </h1>
        <p>
          {status === 'invalid'
            ? 'Check the link and try again.'
            : status === 'not-found'
              ? 'Ask for a new link.'
              : 'Please try this link again later.'}
        </p>
        {status === 'unavailable' && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        )}
      </section>
    );
  },
});

/** Every view route reads the same raw search object; each view parses what it needs. */
function view(path: string, Component: ComponentType) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path,
    validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
    component: () => (
      <Suspense fallback={<RouteLoadingScreen />}>
        <Component />
      </Suspense>
    ),
  });
}

/**
 * Analyze and Compare, which a long link opens. An address with `share` in it is a share: it is read
 * by the share contract alone and checked down to its layouts, then the view opens on those layouts
 * and layers with the reader's own analysis settings, the link's marker left behind. One that is
 * not a share, or not a valid one, opens nothing.
 */
function shareView(path: '/analyze' | '/compare', Component: ComponentType) {
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path,
    validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
    beforeLoad: async ({ search, location, preload, abortController }) => {
      if (search.share === undefined) return { shareError: null };
      const opened = await openShareAddress(location.publicHref, window.location.origin);
      if (!opened.ok) {
        if (!preload && !abortController.signal.aborted)
          track('operation_failed', { operation: 'share', category: 'invalid' });
        return { shareError: opened.error };
      }
      if (!preload && !abortController.signal.aborted) recordShare('share_opened', opened.target);
      throw redirect({ to: path, search: openedSearch(opened.target), replace: true });
    },
    component: () => {
      const { shareError } = route.useRouteContext();
      return shareError ? (
        <ErrorAlert message={shareError} />
      ) : (
        <Suspense fallback={<RouteLoadingScreen />}>
          <Component />
        </Suspense>
      );
    },
  });
  return route;
}

const analyzeRoute = shareView('/analyze', AnalyzeView);
const rulesRoute = view('/rules', RulesView);
const compareRoute = shareView('/compare', CompareView);
const corpusRoute = view('/corpus', CorpusView);
const libraryRoute = view('/library', LibraryView);
const guideRoute = view('/guide', GuideView);
const guidePageRoute = view('/guide/$page', GuideView);

/**
 * A layout or a comparison by a readable public address, `/layout/<ref>/` and `/compare/<a>/<b>/`
 * (`parsePublicPath`). It opens Analyze or Compare with the link's defaults and the named layouts
 * only, whatever the query or the `#` says: a public address carries no settings and no snapshot.
 * The layouts are the build's and the public community source's, never a lookup that could reach a
 * custom layout of the same name. What no layout answers to is said, and no other is opened.
 */
function publicRoute(path: '/layout/$ref' | '/compare/$a/$b') {
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path,
    // Dropped: only the path names what opens.
    validateSearch: (): RawSearch => ({}),
    loader: async ({ location }) => {
      const parsed = parsePublicPath(location.pathname);
      if (!parsed) return { reason: 'invalid' as const, name: '' };
      if (parsed.route === 'layout') {
        const found = await resolvePublicRef(parsed.ref);
        if (found.ok)
          throw redirect({ to: '/analyze', search: { layout: found.ref }, replace: true });
        return found;
      }
      const [a, b] = await Promise.all([resolvePublicRef(parsed.a), resolvePublicRef(parsed.b)]);
      if (a.ok && b.ok)
        throw redirect({ to: '/compare', search: { layout: a.ref, b: b.ref }, replace: true });
      return a.ok ? b : a;
    },
    component: () => {
      const missing = route.useLoaderData();
      return <PublicLayoutNotFound reason={missing.reason} name={missing.name} />;
    },
  });
  return route;
}

const publicLayoutRoute = publicRoute('/layout/$ref');
const publicCompareRoute = publicRoute('/compare/$a/$b');

const routeTree = rootRoute.addChildren([
  homeRoute,
  analyzeRoute,
  compareRoute,
  rulesRoute,
  corpusRoute,
  libraryRoute,
  guideRoute,
  guidePageRoute,
  publicLayoutRoute,
  publicCompareRoute,
]);

export function createAppRouter(
  options: Parameters<typeof createRouter>[0] extends never
    ? never
    : Partial<Parameters<typeof createRouter>[0]> = {},
) {
  return createRouter({
    routeTree,
    basepath: import.meta.env.BASE_URL,
    parseSearch,
    stringifySearch,
    // Layouts that were never saved ride after the `#` in the address; see `url/fragment.ts`.
    rewrite: inlineInFragment,
    defaultPreload: false,
    ...options,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
