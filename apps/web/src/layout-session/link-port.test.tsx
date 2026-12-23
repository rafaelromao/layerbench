import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../state/toasts.js';
import { MemoryLink } from '../test/memory-link.js';
import { addressTooLong } from '../url/address-budget.js';
import { parseParams, type RawSearch } from '../url/params.js';
import {
  LAYOUT_TOO_LARGE_MESSAGE,
  OPEN_TOO_LONG_MESSAGE,
  RESTORE_TOO_LONG_MESSAGE,
} from './analyze-search.js';
import { useRouterLink } from './router-link.js';
import type { LinkPort } from './session.js';

/**
 * The whole link port, one contract for both links: the router's, on Analyze in a router of its own
 * with a memory history, and the memory link tests of the session use, on the same address budget.
 * `link.test.tsx` holds them to reading, writing and following the link; this, to the rest.
 */

/** A query parameter long enough that no address that keeps it fits. */
const OVERSIZED = { padding: 'x'.repeat(8_000) };
/** A custom layout's reference no address can take: the query carries it, and is too long for it. */
const UNFITTING = `custom:${'x'.repeat(8_000)}`;

interface Harness {
  link: LinkPort;
  /** The address the link names now, once what was written has landed. */
  address(): Promise<RawSearch>;
  /** Someone else puts `ref` in the link: a link followed. */
  follow(ref: string): Promise<void>;
  /** Back, to the address before the last link followed. */
  back(): Promise<void>;
  /** What the link told the user, in order. */
  told(): string[];
}

let messages: string[] = [];
afterEach(() => {
  messages = [];
  vi.restoreAllMocks();
});

function memoryHarness(start: string, query: RawSearch = {}): Harness {
  const link = new MemoryLink(start, 2, {
    tooLong: (search) => addressTooLong('analyze', search, window.location.origin),
    checkpoints: true,
    query,
  });
  const before: string[] = [];
  return {
    link,
    address: async () => link.address,
    follow: async (ref) => {
      before.push(link.current());
      link.visit(ref);
    },
    back: async () => link.visit(before.pop() ?? start),
    told: () => link.messages,
  };
}

async function routerHarness(start: string, query: RawSearch = {}): Promise<Harness> {
  vi.spyOn(toast, 'error').mockImplementation((text) => {
    messages.push(text);
  });
  let link: LinkPort | null = null;
  function Probe() {
    link = useRouterLink();
    return null;
  }
  const root = createRootRoute({ component: Outlet });
  const analyze = createRoute({
    getParentRoute: () => root,
    path: '/analyze',
    validateSearch: (search: Record<string, unknown>): RawSearch => search as RawSearch,
    component: Probe,
  });
  const initial = new URLSearchParams({ layout: start, layer: '2', ...query });
  const router = createRouter({
    routeTree: root.addChildren([analyze]),
    history: createMemoryHistory({ initialEntries: [`/analyze?${initial}`] }),
  });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(link).not.toBeNull());
  const search = () => router.state.location.search as RawSearch;
  return {
    get link() {
      return link as LinkPort;
    },
    async address() {
      await waitFor(() => expect(parseParams(search()).layoutRef).toBe(link?.current()));
      return search();
    },
    async follow(ref) {
      await act(() => router.navigate({ to: '/analyze', search: { layout: ref } as never }));
    },
    async back() {
      const left = router.state.location.href;
      await act(async () => router.history.back());
      await waitFor(() => expect(router.state.location.href).not.toBe(left));
    },
    told: () => messages,
  };
}

describe.each([
  ['in memory', async (start: string, query?: RawSearch) => memoryHarness(start, query)],
  ['through the router', routerHarness],
])('The link port, %s', (_, harness) => {
  it('counts a navigation, not a write of its own', async () => {
    const h = await harness('qwerty');
    const before = h.link.revision();
    h.link.write('colemak', 'edit');
    await h.address();
    await act(async () => {});
    expect(h.link.revision()).toBe(before);
    await h.follow('dvorak');
    await waitFor(() => expect(h.link.revision()).toBeGreaterThan(before));
  });

  it('counts Back to the reference it wrote last as a navigation', async () => {
    const h = await harness('qwerty');
    h.link.write('colemak', 'edit');
    await h.address();
    await h.follow('dvorak');
    const before = h.link.revision();
    await h.back();
    await waitFor(() => expect(h.link.current()).toBe('colemak'));
    expect(h.link.revision()).toBeGreaterThan(before);
  });

  it('tells whoever listens of a link followed, not of a write of its own', async () => {
    const h = await harness('qwerty');
    const heard: string[] = [];
    const stop = h.link.subscribe((ref) => heard.push(ref));
    h.link.write('colemak', 'edit');
    await h.address();
    await act(async () => {});
    expect(heard).toEqual([]);
    await h.follow('dvorak');
    await waitFor(() => expect(heard).toEqual(['dvorak']));
    stop();
    await h.follow('engram');
    await waitFor(() => expect(h.link.current()).toBe('engram'));
    expect(heard).toEqual(['dvorak']);
  });

  it('forgets the custom layout it opened once a link is followed', async () => {
    const h = await harness('qwerty');
    expect(h.link.openSaved('custom:mine', { ref: 'inline:mine', tooLarge: false })).toBe(true);
    await h.address();
    await h.follow('inline:other');
    await waitFor(() => expect(h.link.current()).toBe('inline:other'));
    // An edit too large to carry has nothing to be kept under now.
    h.link.write('inline:draft', 'edit', undefined, true);
    expect(h.link.current()).toBe('inline:other');
    expect((await h.address()).layout).toBe('inline:other');
    expect(h.told()).toEqual([LAYOUT_TOO_LARGE_MESSAGE]);
  });

  it('allows a layout picked that the address can take, and refuses one it cannot, saying so', async () => {
    const h = await harness('qwerty');
    expect(h.link.canOpen('colemak')).toBe(true);
    expect(h.told()).toEqual([]);
    expect(h.link.canOpen(UNFITTING)).toBe(false);
    expect(h.told()).toEqual([OPEN_TOO_LONG_MESSAGE]);
    expect(h.link.current()).toBe('qwerty');
  });

  it('opens a custom layout carried whole, on its first layer, and falls back to it after', async () => {
    const h = await harness('qwerty');
    expect(h.link.openSaved('custom:mine', { ref: 'inline:mine', tooLarge: false })).toBe(true);
    expect(h.link.current()).toBe('inline:mine');
    const address = await h.address();
    expect(address.layout).toBe('inline:mine');
    expect(parseParams(address).layer).toBe(0);
    expect(h.told()).toEqual([]);
    // An edit too large to carry is kept under the custom layout opened, which the address no
    // longer names.
    h.link.write('inline:draft', 'edit', undefined, true);
    expect(h.link.current()).toBe('custom:mine');
    expect((await h.address()).layout).toBe('custom:mine');
    expect(h.told()).toEqual([LAYOUT_TOO_LARGE_MESSAGE]);
  });

  it('opens a custom layout too large to carry by its custom reference', async () => {
    const h = await harness('qwerty');
    expect(h.link.openSaved('custom:mine', { ref: 'inline:mine', tooLarge: true })).toBe(true);
    expect(h.link.current()).toBe('custom:mine');
    expect((await h.address()).layout).toBe('custom:mine');
    expect(h.told()).toEqual([LAYOUT_TOO_LARGE_MESSAGE]);
  });

  it('opens a variant too large to carry by its reference, and keeps an edit of it under that', async () => {
    const h = await harness('qwerty');
    expect(h.link.openSaved('variant:v', { ref: 'inline:v', tooLarge: true })).toBe(true);
    expect((await h.address()).layout).toBe('variant:v');
    h.link.write('inline:draft', 'edit', undefined, true);
    expect(h.link.current()).toBe('variant:v');
    expect((await h.address()).layout).toBe('variant:v');
    // Another layout picked, there is no variant to keep an edit under.
    h.link.write('qwerty', 'open');
    await h.address();
    h.link.write('inline:draft', 'edit', undefined, true);
    expect(h.link.current()).toBe('qwerty');
  });

  it('refuses a custom layout no address can take, saying so', async () => {
    const h = await harness('qwerty');
    expect(h.link.openSaved(UNFITTING, { ref: 'inline:mine', tooLarge: true })).toBe(false);
    expect(h.link.current()).toBe('qwerty');
    expect((await h.address()).layout).toBe('qwerty');
    expect(h.told()).toEqual([OPEN_TOO_LONG_MESSAGE]);
  });

  it('restores the layout as saved, on the layer asked for', async () => {
    const h = await harness('inline:edited');
    expect(h.link.restore({ ref: 'inline:clean', tooLarge: false }, 1)).toBe(true);
    expect(h.link.current()).toBe('inline:clean');
    expect(parseParams(await h.address()).layer).toBe(1);
  });

  it('restores a layout too large to carry by its custom reference', async () => {
    const h = await harness('inline:edited');
    expect(h.link.restore({ ref: 'inline:clean', tooLarge: true }, 1, 'custom:mine')).toBe(true);
    expect(h.link.current()).toBe('custom:mine');
    expect(parseParams(await h.address()).layer).toBe(1);
  });

  it('refuses to restore what no address can take, saying so', async () => {
    const h = await harness('inline:edited');
    expect(h.link.restore({ ref: 'inline:clean', tooLarge: true }, 1)).toBe(false);
    expect(h.link.restore({ ref: 'inline:clean', tooLarge: true }, 1, UNFITTING)).toBe(false);
    expect(h.link.current()).toBe('inline:edited');
    expect(h.told()).toEqual([RESTORE_TOO_LONG_MESSAGE, RESTORE_TOO_LONG_MESSAGE]);
  });

  it('leaves the address as it is for a rename of a layout it does not name', async () => {
    const h = await harness('qwerty');
    const snapshot = { ref: 'inline:renamed', tooLarge: false };
    expect(h.link.canRename('custom:mine', 'custom:renamed', snapshot)).toBe(true);
    let renamed = false;
    await act(async () => {
      renamed = await h.link.commitRename('custom:mine', 'custom:renamed', snapshot);
    });
    expect(renamed).toBe(true);
    expect(h.link.current()).toBe('qwerty');
  });

  it('puts a renamed layout in place of its old custom reference, the layer kept', async () => {
    const h = await harness('custom:mine');
    const snapshot = { ref: 'inline:renamed', tooLarge: false };
    expect(h.link.canRename('custom:mine', 'custom:renamed', snapshot)).toBe(true);
    let renamed = false;
    await act(async () => {
      renamed = await h.link.commitRename('custom:mine', 'custom:renamed', snapshot);
    });
    expect(renamed).toBe(true);
    expect(h.link.current()).toBe('inline:renamed');
    expect(parseParams(await h.address()).layer).toBe(2);
    // An edit too large to carry is kept under the new name.
    h.link.write('inline:draft', 'edit', undefined, true);
    expect(h.link.current()).toBe('custom:renamed');
  });

  it('puts the new custom reference in place of the old when the renamed layout is too large', async () => {
    const h = await harness('custom:mine');
    const snapshot = { ref: 'inline:renamed', tooLarge: true };
    expect(h.link.canRename('custom:mine', 'custom:renamed', snapshot)).toBe(true);
    let renamed = false;
    await act(async () => {
      renamed = await h.link.commitRename('custom:mine', 'custom:renamed', snapshot);
    });
    expect(renamed).toBe(true);
    expect(h.link.current()).toBe('custom:renamed');
  });

  it('refuses a rename no address can take', async () => {
    const h = await harness('custom:mine', OVERSIZED);
    const snapshot = { ref: 'inline:renamed', tooLarge: true };
    expect(h.link.canRename('custom:mine', 'custom:renamed', snapshot)).toBe(false);
    let renamed = true;
    await act(async () => {
      renamed = await h.link.commitRename('custom:mine', 'custom:renamed', snapshot);
    });
    expect(renamed).toBe(false);
    expect(h.link.current()).toBe('custom:mine');
  });

  it('keeps a checkpoint as an edit, on the layer named, and says it was published', async () => {
    const h = await harness('qwerty');
    const published = vi.fn();
    h.link.checkpoint('local-draft:L', { published });
    expect(h.link.current()).toBe('local-draft:L');
    expect(parseParams(await h.address()).layer).toBe(2);
    await waitFor(() => expect(published).toHaveBeenCalledTimes(1));
  });
});

describe('The memory link', () => {
  it('refuses a checkpoint unless it is made to keep them', async () => {
    const link = new MemoryLink('qwerty');
    const published = vi.fn();
    link.checkpoint('local-draft:L', { published });
    await Promise.resolve();
    expect(link.current()).toBe('qwerty');
    expect(link.writes).toEqual([]);
    expect(link.messages).toEqual([]);
    expect(published).not.toHaveBeenCalled();
  });
});
