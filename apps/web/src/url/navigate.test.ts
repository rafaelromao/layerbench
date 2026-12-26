import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { addressTooLong } from './address-budget.js';
import { type Navigate, updateSearch, writeSearch } from './navigate.js';
import type { RawSearch } from './params.js';

/**
 * A router with the routes whose address has a budget, each reading its search as it comes, as the
 * app's do; its `navigate` records the options it is handed.
 */
function routerAt(path: string) {
  const root = createRootRoute();
  const routes = ['/analyze', '/compare', '/library'].map((route) =>
    createRoute({
      getParentRoute: () => root,
      path: route,
      validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
    }),
  );
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createRouter({ routeTree: root.addChildren(routes), history });
  const asked: Record<string, unknown>[] = [];
  const navigate: Navigate = (opts) => {
    const { search: _search, ...rest } = opts;
    asked.push(rest);
    return router.navigate(opts);
  };
  return {
    navigate,
    asked,
    load: () => router.load(),
    search: () => router.state.location.search,
    entries: () => history.length,
  };
}

/** A search whose address no browser or static host would open. */
const TOO_LONG: RawSearch = { corpus: 'en-general', rules: `custom:${'r'.repeat(8_000)}` };

describe('Writing a search', () => {
  it('writes one that fits, answering at once, with the options it is given', async () => {
    const router = routerAt('/library?corpus=en-general');
    await router.load();
    const refused = vi.fn();

    const wrote = writeSearch(
      router.navigate,
      'library',
      { corpus: 'pt-br-general' },
      { replace: true, resetScroll: false, refused },
    );

    expect(wrote).toBe(true);
    expect(router.asked).toEqual([{ to: '/library', replace: true, resetScroll: false }]);
    await vi.waitFor(() => expect(router.search()).toEqual({ corpus: 'pt-br-general' }));
    expect(router.entries()).toBe(1);
    expect(refused).not.toHaveBeenCalled();
  });

  it('takes a new history entry when not told to replace, and passes on no option it was not given', async () => {
    const router = routerAt('/library?corpus=en-general');
    await router.load();

    expect(writeSearch(router.navigate, 'analyze', { layout: 'qwerty' })).toBe(true);

    expect(router.asked).toEqual([{ to: '/analyze' }]);
    await vi.waitFor(() => expect(router.search()).toEqual({ layout: 'qwerty' }));
    expect(router.entries()).toBe(2);
  });

  it('refuses one too long: says so, and never asks the router', async () => {
    const router = routerAt('/compare?corpus=en-general');
    await router.load();
    const refused = vi.fn();
    expect(addressTooLong('compare', TOO_LONG, window.location.origin)).toBe(true);

    const wrote = writeSearch(router.navigate, 'compare', TOO_LONG, { replace: true, refused });

    expect(wrote).toBe(false);
    expect(refused).toHaveBeenCalledOnce();
    expect(router.asked).toEqual([]);
    expect(router.search()).toEqual({ corpus: 'en-general' });
    expect(router.entries()).toBe(1);
  });
});

describe('Updating a search', () => {
  it('applies the update to the search the router holds, answering once it has settled', async () => {
    const router = routerAt('/analyze?corpus=en-general&layout=qwerty');
    await router.load();
    const refused = vi.fn();
    const update = vi.fn((previous: RawSearch) => ({ ...previous, heat: 'effort' }));

    const answer = updateSearch(router.navigate, 'analyze', update, {
      replace: true,
      resetScroll: false,
      refused,
    });

    expect(router.asked).toEqual([{ to: '/analyze', replace: true, resetScroll: false }]);
    await expect(answer).resolves.toBe(true);
    expect(update).toHaveBeenCalledWith({ corpus: 'en-general', layout: 'qwerty' });
    expect(router.search()).toEqual({ corpus: 'en-general', layout: 'qwerty', heat: 'effort' });
    expect(router.entries()).toBe(1);
    expect(refused).not.toHaveBeenCalled();
  });

  it('keeps the search as it was when the update would be too long, saying so as it is applied', async () => {
    const router = routerAt('/analyze?corpus=en-general&layout=qwerty');
    await router.load();
    const refused = vi.fn();

    const answer = updateSearch(
      router.navigate,
      'analyze',
      (previous) => ({
        ...previous,
        ...TOO_LONG,
      }),
      { replace: true, refused },
    );

    // Told while the router applies it, before any answer.
    expect(refused).toHaveBeenCalledOnce();
    await expect(answer).resolves.toBe(false);
    expect(router.search()).toEqual({ corpus: 'en-general', layout: 'qwerty' });
    expect(router.entries()).toBe(1);
  });

  it('answers for the last time the router applied it', async () => {
    const refused = vi.fn();
    // A router that applies an update twice: to a search it fits, then to one it does not.
    const navigate: Navigate = async (opts) => {
      const apply = opts.search as unknown as (previous: RawSearch) => RawSearch;
      apply({ corpus: 'en-general' });
      apply({ corpus: 'en-general', rules: TOO_LONG.rules });
    };

    const answer = await updateSearch(
      navigate,
      'analyze',
      (previous) => ({ ...previous, heat: 'effort' }),
      { refused },
    );

    expect(answer).toBe(false);
    expect(refused).toHaveBeenCalledOnce();
  });

  it('answers once the navigation has settled, not before', async () => {
    let settle = () => {};
    const navigate: Navigate = (opts) => {
      (opts.search as unknown as (previous: RawSearch) => RawSearch)({ corpus: 'en-general' });
      return new Promise<void>((resolve) => {
        settle = resolve;
      });
    };
    let answered = false;
    const answer = updateSearch(navigate, 'library', (previous) => previous).then((wrote) => {
      answered = true;
      return wrote;
    });

    // Every tick queued so far, and the timers due now, have run: the navigation has not settled.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(answered).toBe(false);
    settle();
    await expect(answer).resolves.toBe(true);
  });
});

describe('The cast of a search for the router', () => {
  it('is made in one module of the app, besides the link port and a binding', () => {
    const src = resolve(process.cwd(), 'src');
    const casts = new Map<string, number>();
    for (const name of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name) || name.startsWith('test/')) continue;
      const count = readFileSync(join(src, name), 'utf8').match(/\bas never\b/g)?.length ?? 0;
      if (count > 0) casts.set(name, count);
    }
    expect(
      Object.fromEntries(casts),
      'A search goes through writeSearch or updateSearch (url/navigate.ts), or to a call that names its route, which the router types with no cast',
    ).toEqual({
      'url/navigate.ts': 1,
      // The link port's own writes of the address (`restore`, `openSaved`, `commitRename`, `write`),
      // left to the link port.
      'layout-session/router-link.ts': 4,
      // A binding, not a search.
      'views/edit/inspector/binding-changes.ts': 1,
    });
  });
});
