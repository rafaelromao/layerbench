import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { type ComponentType, lazy, Suspense } from 'react';
import { NotFoundScreen, RouteErrorScreen, RouteLoadingScreen } from './components/RouteScreens.js';
import { Shell } from './components/Shell.js';
import { inlineInFragment } from './url/fragment.js';
import type { RawSearch } from './url/params.js';
import { parsePortableTarget } from './url/share-target.js';
import { snapshotCode } from './url/snapshot-code.js';
import { openSnapshotTarget } from './url/snapshot-target.js';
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
  if (new URLSearchParams(searchStr).getAll('share').length > 1) out.__duplicateShare = '1';
  return out;
}

/** Keys are sorted and empty values dropped, so the same state always produces the same link. */
function stringifySearch(search: RawSearch): string {
  const sp = new URLSearchParams();
  for (const key of Object.keys(search).sort()) {
    if (key === '__duplicateShare') continue;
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
    const params = new URLSearchParams(location.searchStr);
    const oauth = ['code', 'state', 'error', 'error_description', 'error_uri'].some((key) =>
      params.has(key),
    );
    const code = search.__duplicateShare
      ? { kind: 'invalid' as const }
      : snapshotCode(location.searchStr);
    if (oauth || code.kind === 'absent') throw redirect({ to: '/library', search, replace: true });
    return { snapshotCode: code };
  },
  loader: async ({ context }) => {
    const code = context.snapshotCode;
    if (code.kind !== 'code' || import.meta.env.VITE_SNAPSHOT_SHARING_ENABLED !== 'true')
      return { status: code.kind === 'invalid' ? 'invalid' : 'unavailable' };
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
        return { status: 'unavailable' };
      const body: unknown = await response.json();
      if (
        response.status === 404 &&
        body !== null &&
        typeof body === 'object' &&
        'error' in body &&
        body.error === 'not-found'
      )
        return { status: 'not-found' };
      if (
        response.ok &&
        body !== null &&
        typeof body === 'object' &&
        'target' in body &&
        typeof body.target === 'string'
      )
        target = body.target;
    } catch {
      return { status: 'unavailable' };
    }
    if (!target) return { status: 'unavailable' };
    const verified = await openSnapshotTarget(target, window.location.origin);
    if (!verified.ok) return { status: 'invalid' };
    const parsed = parsePortableTarget(target, window.location.origin, true, true);
    if (!parsed.ok) return { status: 'invalid' };
    throw redirect({ to: `/${parsed.route}`, search: parsed.search, replace: true });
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

const analyzeRoute = view('/analyze', AnalyzeView);
const rulesRoute = view('/rules', RulesView);
const compareRoute = view('/compare', CompareView);
const corpusRoute = view('/corpus', CorpusView);
const libraryRoute = view('/library', LibraryView);
const guideRoute = view('/guide', GuideView);
const guidePageRoute = view('/guide/$page', GuideView);

const routeTree = rootRoute.addChildren([
  homeRoute,
  analyzeRoute,
  compareRoute,
  rulesRoute,
  corpusRoute,
  libraryRoute,
  guideRoute,
  guidePageRoute,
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
