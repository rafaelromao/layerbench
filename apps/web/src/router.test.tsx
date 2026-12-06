import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createMemoryHistory,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { initGitHubSession, signOut } from './auth/github-session.js';
import { setCommunitySource } from './community/community.js';
import { AnalysisClientProvider, CustomCorporaProvider } from './engine/client-context.js';
import { createAppRootRoute } from './router.js';
import { IndexedDbAdapter } from './storage/indexeddb.js';
import { StorageProvider } from './storage/use-storage.js';
import { branchWith, communityDoc } from './test/community.js';
import { renderRoute, testClient } from './test/render.js';
import type { RawSearch } from './url/params.js';
import { LibraryView } from './views/LibraryView.js';

function renderThrowingRoute(error: Error) {
  const root = createAppRootRoute();
  const broken = createRoute({
    getParentRoute: () => root,
    path: '/broken',
    component: () => {
      throw error;
    },
  });
  const library = createRoute({
    getParentRoute: () => root,
    path: '/library',
    validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
    component: LibraryView,
  });
  const router = createRouter({
    routeTree: root.addChildren([broken, library]),
    history: createMemoryHistory({ initialEntries: ['/broken'] }),
    basepath: '/',
  });
  render(
    <AnalysisClientProvider client={testClient()}>
      <StorageProvider adapter={new IndexedDbAdapter('layerbench-router-error')}>
        <CustomCorporaProvider>
          <RouterProvider router={router as never} />
        </CustomCorporaProvider>
      </StorageProvider>
    </AnalysisClientProvider>,
  );
  return router;
}

describe('unknown addresses', () => {
  it('shows a not-found screen inside the app shell with a way to the Library', async () => {
    renderRoute('/not-a-layerbench-view');

    await screen.findByRole('heading', { name: 'Page not found' });
    const main = document.getElementById('main');
    expect(main).not.toBeNull();
    expect(
      await within(main as HTMLElement).findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(within(main as HTMLElement).getByText(/could not find that page/i)).toBeInTheDocument();
    expect(
      within(main as HTMLElement).getByRole('link', { name: 'Back to the Library' }),
    ).toHaveAttribute('href', '/library');
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });
});

describe('homepage snapshot links', () => {
  it('reports a malformed code without contacting the sharing service', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    renderRoute('/?share=bad');
    expect(await screen.findByRole('heading', { name: 'Invalid share link' })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/share'))).toBe(false);
    fetch.mockRestore();
  });

  it('opens a verified public target when sharing is enabled', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ target: '/analyze?corpus=pt-br-general&layout=qwerty&share=1' }),
        {
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    const route = renderRoute('/?share=xPt0aO&utm=discard&__duplicateShare=1#share=other');
    await waitFor(() => expect(route.currentPath()).toBe('/analyze'));
    expect(route.currentSearch()).not.toContain('utm');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/share/xPt0aO'),
      expect.objectContaining({ credentials: 'omit', cache: 'no-store' }),
    );
    fetch.mockRestore();
    vi.unstubAllEnvs();
  });

  it('ignores unrelated duplicate-marker parameter on homepage', async () => {
    const route = renderRoute('/?__duplicateShare=1');
    await waitFor(() => expect(route.currentPath()).toBe('/library'));
  });

  it.each(['analyze', 'compare'])('preserves inline snapshots when opening %s', async (view) => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    const blob = readFileSync(
      resolve(process.cwd(), '../../packages/core/golden/inline-magic-romak.txt'),
      'utf8',
    ).trim();
    const inline = encodeURIComponent(`inline:${blob}`);
    const fragment = view === 'compare' ? `b=${inline}&layout=${inline}` : `layout=${inline}`;
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ target: `/${view}?corpus=en-general&share=1#${fragment}` }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const route = renderRoute('/?share=xPt0aO');
    await waitFor(() => expect(route.currentPath()).toBe(`/${view}`));
    const hash = new URL(route.currentAddress(), location.origin).hash.slice(1);
    const values = new URLSearchParams(hash);
    expect(values.get('layout')).toBe(`inline:${blob}`);
    if (view === 'compare') expect(values.get('b')).toBe(`inline:${blob}`);
    fetch.mockRestore();
    vi.unstubAllEnvs();
  });

  it('reports blocked sharing as unavailable rather than expired', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ error: 'blocked' }), { status: 503 }));
    renderRoute('/?share=xPt0aO');
    expect(
      await screen.findByRole('heading', { name: 'Sharing is temporarily unavailable' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fetch.mockRestore();
    vi.unstubAllEnvs();
  });

  it('never looks up duplicate codes', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    const fetch = vi.spyOn(globalThis, 'fetch');
    renderRoute('/?share=xPt0aO&share=xPt0aO');
    expect(await screen.findByRole('heading', { name: 'Invalid share link' })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/share'))).toBe(false);
    fetch.mockRestore();
    vi.unstubAllEnvs();
  });

  it.each(['/?share=1#share=xPt0aO', '/?share=1&share=xPt0aO#share=xPt0aO'])(
    'does not rewrite homepage code from fragment: %s',
    async (address) => {
      vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
      const fetch = vi.spyOn(globalThis, 'fetch');
      renderRoute(address);
      expect(
        await screen.findByRole('heading', { name: 'Invalid share link' }),
      ).toBeInTheDocument();
      expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/share'))).toBe(false);
      fetch.mockRestore();
      vi.unstubAllEnvs();
    },
  );
});

describe('rendering errors', () => {
  it('shows recovery actions and lets the Library open', async () => {
    const user = userEvent.setup();
    const router = renderThrowingRoute(new Error('The view failed to load'));

    await screen.findByRole('heading', { name: 'This page could not be loaded' });
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('The view failed to load');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the Library' })).toHaveAttribute(
      'href',
      '/library',
    );
    expect(screen.getByRole('link', { name: 'Open an issue' })).toHaveAttribute(
      'href',
      'https://github.com/rafaelromao/layerbench/issues/new',
    );

    await user.click(screen.getByRole('link', { name: 'Back to the Library' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/library'));
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
  });

  it('redacts credentials but keeps diagnostic context', async () => {
    const token = 'ghu_layerbench-test-token';
    const session = 'sealed-session-test-value';
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            available: true,
            signedIn: true,
            token,
            session,
            login: 'tester',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    await initGitHubSession();

    renderThrowingRoute(
      new Error(
        `Rendering failed. access_token=${token}; session=${session}; diagnostic context remains.`,
      ),
    );

    const message = await screen.findByRole('alert');
    const routeScreen = screen.getByRole('region', { name: 'This page could not be loaded' });
    expect(message).toHaveTextContent('Rendering failed.');
    expect(message).toHaveTextContent('diagnostic context remains.');
    expect(routeScreen).not.toHaveTextContent(token);
    expect(routeScreen).not.toHaveTextContent(session);

    await signOut();
    vi.unstubAllGlobals();
  });
});

describe('public layout addresses', () => {
  const analyzed = (r: ReturnType<typeof renderRoute>) =>
    waitFor(() => expect(r.currentPath()).toBe('/analyze'));

  it('opens a bundled layout with the defaults, with or without the slash', async () => {
    for (const path of ['/layout/magic-romak/', '/layout/magic-romak']) {
      const route = renderRoute(path);
      await analyzed(route);
      expect(Object.fromEntries(new URLSearchParams(route.currentSearch()))).toEqual({
        layout: 'magic-romak',
      });
      route.unmount();
    }
  });

  it('ignores settings, snapshot parameters and fragments on a public address', async () => {
    const route = renderRoute(
      '/layout/qwerty/?corpus=en-general&layer=2&share=1&s=abc&rules=custom:x#layout=zz',
    );
    await analyzed(route);
    expect(Object.fromEntries(new URLSearchParams(route.currentSearch()))).toEqual({
      layout: 'qwerty',
    });
  });

  it('opens a comparison in the order named, mixed pairs and self-comparisons included', async () => {
    setCommunitySource(branchWith(communityDoc('my-board', 'My board')));
    for (const [path, a, b] of [
      ['/compare/magic-romak/graphite/', 'magic-romak', 'graphite'],
      ['/compare/graphite/magic-romak', 'graphite', 'magic-romak'],
      ['/compare/qwerty/qwerty/', 'qwerty', 'qwerty'],
      ['/compare/qwerty/community:my-board/', 'qwerty', 'community:my-board'],
      ['/compare/community:my-board/graphite/', 'community:my-board', 'graphite'],
    ] as const) {
      const route = renderRoute(path);
      await waitFor(() => expect(route.currentPath()).toBe('/compare'));
      expect(Object.fromEntries(new URLSearchParams(route.currentSearch()))).toEqual({
        layout: a,
        b,
      });
      route.unmount();
    }
  });

  it('opens a community alias as the bundled layout once it is promoted', async () => {
    setCommunitySource(branchWith());
    const route = renderRoute('/layout/community:graphite/');
    await analyzed(route);
    expect(new URLSearchParams(route.currentSearch()).get('layout')).toBe('graphite');
  });

  it('says so for a removed layout, and opens no other layout, nor reaches a Worker', async () => {
    setCommunitySource(branchWith());
    const fetch = vi.spyOn(globalThis, 'fetch');
    renderRoute('/layout/community:gone/');
    expect(await screen.findByRole('heading', { name: 'Layout not found' })).toBeInTheDocument();
    cleanup();
    renderRoute('/compare/qwerty/no-such-layout/');
    expect(await screen.findByRole('heading', { name: 'Layout not found' })).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/api/'))).toEqual([]);
    fetch.mockRestore();
  });

  it.each([
    '/layout/Magic-Romak/',
    '/layout/community%3Aabc/',
    '/layout/a/b/',
    '/compare/qwerty/',
    '/layout/',
  ])('never opens a view for %s', async (path) => {
    const route = renderRoute(path);
    await screen.findByRole('heading', { name: /not found|Invalid layout link/ });
    expect(route.currentPath()).not.toMatch(/^\/(analyze|compare)$/);
  });

  it('never opens a layout for a traversal, which the router resolves away', async () => {
    const route = renderRoute('/layout/%2e%2e/');
    await waitFor(() => expect(route.currentPath()).toBe('/library'));
  });

  it('leaves the interactive routes and the homepage share code alone', async () => {
    const route = renderRoute('/compare?layout=qwerty&b=graphite&layer=1');
    await waitFor(() => expect(route.currentPath()).toBe('/compare'));
    expect(new URLSearchParams(route.currentSearch()).get('layer')).toBe('1');
    route.unmount();
    renderRoute('/?share=bad');
    expect(await screen.findByRole('heading', { name: 'Invalid share link' })).toBeInTheDocument();
  });
});
