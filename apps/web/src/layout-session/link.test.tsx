import { bundledLayout, toCanonicalJson } from '@layerbench/core';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryLink } from '../test/memory-link.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { parseParams, type RawSearch } from '../url/params.js';
import { webDrafts } from './drafts.js';
import { layoutSnapshot, openLayout } from './open.js';
import { useRouterLink } from './router-link.js';
import { createLayoutSession, type LinkPort } from './session.js';

/** A link to test, and how the world changes it: a link followed, then Back. */
interface Harness {
  link: LinkPort;
  layer(): number;
  /** Someone else puts `ref` in the link: a link followed. */
  follow(ref: string): Promise<void>;
  /** Back, to the link before the last one followed. */
  back(): Promise<void>;
  /** Wait until what was written has landed. */
  settled(): Promise<void>;
}

function memoryHarness(start: string): Harness {
  const link = new MemoryLink(start, 2);
  const history = [start];
  return {
    link,
    layer: () => link.layer,
    async follow(ref) {
      history.push(ref);
      link.visit(ref);
    },
    async back() {
      history.pop();
      link.visit(history[history.length - 1]);
    },
    async settled() {},
  };
}

/** The router's link, on Analyze in a router of its own with a memory history. */
async function routerHarness(
  start: string,
  extraQuery = '',
): Promise<Harness & { search(): RawSearch; replace(layout: string): Promise<void> }> {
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
  const router = createRouter({
    routeTree: root.addChildren([analyze]),
    history: createMemoryHistory({
      initialEntries: [`/analyze?layout=${start}&layer=2${extraQuery ? `&${extraQuery}` : ''}`],
    }),
  });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(link).not.toBeNull());
  const search = () => router.state.location.search as RawSearch;
  return {
    get link() {
      return link as LinkPort;
    },
    search,
    layer: () => parseParams(search()).layer,
    async follow(ref) {
      await act(() => router.navigate({ to: '/analyze', search: { layout: ref } as never }));
    },
    async back() {
      await act(async () => router.history.back());
      await waitFor(() => expect(router.state.status).toBe('idle'));
    },
    async settled() {
      await waitFor(() => expect(search().layout).toBe(link?.current()));
    },
    async replace(layout) {
      await act(() =>
        router.navigate({ to: '/analyze', search: { layout, layer: '2' } as never, replace: true }),
      );
    },
  };
}

describe.each([
  ['in memory', async (start: string) => memoryHarness(start)],
  ['through the router', routerHarness],
])('The link, %s', (_, harness) => {
  it('names the layout it opened with', async () => {
    const h = await harness('qwerty');
    expect(h.link.current()).toBe('qwerty');
  });

  it('keeps the current opening and link when a layout pick is refused', async () => {
    const h = await harness('qwerty');
    const storage = new MemoryStorage();
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: {
        canOpen: (ref) => ref !== 'colemak',
        current: () => h.link.current(),
        subscribe: (listener) => h.link.subscribe(listener),
        write: (...args) => h.link.write(...args),
      },
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const before = session.getState();
      await session.open('colemak');
      expect(session.getState()).toBe(before);
      expect(h.link.current()).toBe('qwerty');
      await h.settled();
    } finally {
      session.dispose();
    }
  });

  it('holds what was written, at once and once it lands, and is not heard to change for it', async () => {
    const h = await harness('qwerty');
    const heard: string[] = [];
    h.link.subscribe((ref) => heard.push(ref));
    h.link.write('colemak', 'edit');
    expect(h.link.current()).toBe('colemak');
    await h.settled();
    expect(h.link.current()).toBe('colemak');
    expect(heard).toEqual([]);
  });

  it('reports a published draft without a paired layer, but does not report a refused draft', async () => {
    const h = await harness('qwerty');
    const base = bundledLayout('qwerty')!;
    const accepted = await layoutSnapshot({ ...base, description: 'Accepted draft' });
    const refused = await layoutSnapshot({ ...base, description: 'x'.repeat(3_000_000) });
    const published = vi.fn(() => h.link.current());

    await act(async () => {
      h.link.write(accepted.ref, 'edit', undefined, accepted.tooLarge, { published });
    });
    await h.settled();
    expect(h.link.current()).toBe(accepted.ref);
    expect(published).toHaveReturnedWith(accepted.ref);

    await act(async () => {
      h.link.write(refused.ref, 'edit', undefined, refused.tooLarge, { published });
    });
    await h.settled();
    expect(h.link.current()).toBe(accepted.ref);
    expect(published).toHaveBeenCalledTimes(1);
  });

  it('publishes the resolved layer with the new draft', async () => {
    const h = await harness('magic-romak');
    const base = bundledLayout('magic-romak')!;
    const snapshot = await layoutSnapshot({ ...base, description: 'Draft' });
    const resolveLayer = vi.fn(() => 3);
    const published = vi.fn(() => [h.link.current(), h.layer()]);

    await act(async () => {
      h.link.write(snapshot.ref, 'edit', undefined, snapshot.tooLarge, {
        resolveLayer,
        published,
      });
    });
    await h.settled();

    expect(resolveLayer).toHaveBeenCalledWith(2);
    expect(h.link.current()).toBe(snapshot.ref);
    expect(h.layer()).toBe(3);
    expect(published).toHaveReturnedWith([snapshot.ref, 3]);
  });

  it.each([true, false])('settles a deferred saved pick (accepted: %s)', async (accept) => {
    const h = await harness('qwerty');
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...bundledLayout('colemak')!, id: 'mine' }),
    );
    let writes = 0;
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: {
        current: () => h.link.current(),
        subscribe: (listener) => h.link.subscribe(listener),
        revision: () => h.link.revision?.() ?? writes,
        write: (...args) => {
          writes += 1;
          h.link.write(...args);
        },
        openSaved: (ref, snapshot) => {
          if (!accept) return false;
          if (h.link.openSaved) return h.link.openSaved(ref, snapshot);
          h.link.write(snapshot.ref, 'open');
          return true;
        },
      },
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected the bundled layout to be open');
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const get = storage.get.bind(storage);
      vi.spyOn(storage, 'get').mockImplementation(async (collection, id) => {
        await held;
        return get(collection, id);
      });
      session.edited({ ...state.layout, description: 'Draft edit' }, true);
      const picking = session.open('custom:mine');
      const draft = await session.linkSnapshot();
      await h.settled();
      release();
      await act(() => picking);
      expect(session.getState()).toMatchObject({ storedId: accept ? 'mine' : null });
      if (!accept) expect(h.link.current()).toBe(draft?.ref);
      await h.settled();
    } finally {
      session.dispose();
    }
  });

  it('is heard when anything else changes it: a link followed, and Back', async () => {
    const h = await harness('qwerty');
    const heard: string[] = [];
    h.link.subscribe((ref) => heard.push(ref));
    await h.follow('colemak');
    await waitFor(() => expect(heard).toEqual(['colemak']));
    await h.back();
    await waitFor(() => expect(heard).toEqual(['colemak', 'qwerty']));
    expect(h.link.current()).toBe('qwerty');
  });
});

describe('The link through the router', () => {
  it('cancels a saved pick when edited during snapshot preparation', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...bundledLayout('colemak')!, id: 'mine' }),
    );
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: h.link,
    });
    const Native = globalThis.CompressionStream;
    let release = () => {};
    let signal = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      signal = resolve;
    });
    class HeldCompression {
      readonly readable: ReadableStream<Uint8Array>;
      readonly writable: WritableStream<BufferSource>;
      constructor(format: CompressionFormat) {
        const stream = new Native(format);
        const writer = stream.writable.getWriter();
        this.readable = stream.readable;
        this.writable = new WritableStream({
          async write(chunk) {
            signal();
            await held;
            await writer.write(chunk);
          },
          async close() {
            await writer.close();
          },
          abort(reason) {
            return writer.abort(reason);
          },
        });
      }
    }
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      vi.stubGlobal('CompressionStream', HeldCompression);
      const picking = session.open('custom:mine');
      await started;
      await act(async () =>
        session.edited({ ...state.layout, description: 'Edit during encoding' }, true),
      );
      release();
      await act(() => picking);
      expect(session.getState()).toMatchObject({ opening: state.opening, storedId: null });
      await h.settled();
      await h.follow('colemak');
      await h.back();
      await waitFor(() =>
        expect(session.getState()).toMatchObject({
          status: 'open',
          layout: { description: 'Edit during encoding' },
        }),
      );
    } finally {
      release();
      vi.unstubAllGlobals();
      session.dispose();
    }
  });

  it('cancels a saved pick when the current layout is edited during its read', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...bundledLayout('colemak')!, id: 'mine' }),
    );
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: h.link,
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const get = storage.get.bind(storage);
      vi.spyOn(storage, 'get').mockImplementation(async (collection, id) => {
        await held;
        return get(collection, id);
      });
      const picking = session.open('custom:mine');
      await act(async () => session.edited({ ...state.layout, description: 'Later edit' }, true));
      release();
      await act(() => picking);
      expect(session.getState()).toMatchObject({ opening: state.opening, storedId: null });
      await h.settled();
      await h.follow('colemak');
      await h.back();
      await waitFor(() =>
        expect(session.getState()).toMatchObject({
          status: 'open',
          layout: { description: 'Later edit' },
        }),
      );
    } finally {
      session.dispose();
    }
  });

  it('preserves edits made during a pending pick across navigation and Back', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...bundledLayout('colemak')!, id: 'mine' }),
    );
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: h.link,
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const get = storage.get.bind(storage);
      vi.spyOn(storage, 'get').mockImplementation(async (collection, id) => {
        await held;
        return get(collection, id);
      });
      const picking = session.open('custom:mine');
      await act(async () =>
        session.edited({ ...state.layout, description: 'While picking' }, true),
      );
      await h.settled();
      await h.follow('colemak');
      release();
      await act(() => picking);
      await h.back();
      await waitFor(() =>
        expect(session.getState()).toMatchObject({
          status: 'open',
          layout: { description: 'While picking' },
        }),
      );
    } finally {
      session.dispose();
    }
  });

  it('keeps an oversized unsaved edit in a local reference that can be reopened', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: h.link,
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      const layout = { ...state.layout, description: 'x'.repeat(2_000_001) };
      session.edited(layout, true);
      await act(async () => {
        await session.linkSnapshot();
      });
      await h.settled();
      expect(h.link.current()).toMatch(/^local-draft:/);
      const reopened = await openLayout(h.link.current(), storage);
      expect(reopened).toMatchObject({ ok: true, layout, unsaved: true });
    } finally {
      session.dispose();
    }
  });

  it('releases superseded checkpoints in the same history entry', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    const session = createLayoutSession(
      { storage: () => storage, drafts: webDrafts(null), link: h.link },
      { linkDelayMs: 60_000 },
    );
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      const refs: string[] = [];
      for (const description of ['first', 'second', 'third']) {
        await act(async () => session.edited({ ...state.layout, description }, true));
        await h.settled();
        refs.push(h.link.current());
      }
      expect(await openLayout(refs[0], storage)).toMatchObject({ ok: false });
      expect(await openLayout(refs[2], storage)).toMatchObject({
        ok: true,
        layout: { description: 'third' },
      });
    } finally {
      session.dispose();
    }
  });

  it('keeps a checkpoint referenced by an earlier history entry', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    const session = createLayoutSession(
      { storage: () => storage, drafts: webDrafts(null), link: h.link },
      { linkDelayMs: 60_000 },
    );
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const first = session.getState();
      if (first.status !== 'open') throw new Error('Expected an open layout');
      await act(async () => session.edited({ ...first.layout, description: 'Earlier' }, true));
      const earlierRef = h.link.current();
      await h.follow('colemak');
      await waitFor(() =>
        expect(session.getState()).toMatchObject({ status: 'open', layout: { name: 'Colemak' } }),
      );
      const second = session.getState();
      if (second.status !== 'open') throw new Error('Expected another layout');
      for (const description of ['one', 'two', 'three']) {
        await act(async () => session.edited({ ...second.layout, description }, true));
        await h.settled();
      }
      await h.back();
      await waitFor(() =>
        expect(session.getState()).toMatchObject({
          status: 'open',
          layout: { description: 'Earlier' },
          startsUnsaved: true,
        }),
      );
      expect(h.link.current()).toBe(earlierRef);
    } finally {
      session.dispose();
    }
  });

  it('releases checkpoints once the same entry carries the complete inline draft', async () => {
    const h = await routerHarness('qwerty');
    const storage = new MemoryStorage();
    const session = createLayoutSession(
      { storage: () => storage, drafts: webDrafts(null), link: h.link },
      { linkDelayMs: 60_000 },
    );
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      const state = session.getState();
      if (state.status !== 'open') throw new Error('Expected an open layout');
      await act(async () => session.edited({ ...state.layout, description: 'Draft' }, true));
      const checkpoint = h.link.current();
      await act(async () => {
        await session.linkSnapshot();
      });
      await h.settled();
      expect(h.link.current()).toMatch(/^inline:/);
      await waitFor(async () =>
        expect(await openLayout(checkpoint, storage)).toMatchObject({ ok: false }),
      );
    } finally {
      session.dispose();
    }
  });

  it('keeps the rest of the link as it is, and starts a layout picked on its first layer', async () => {
    const h = await routerHarness('qwerty');
    h.link.write('colemak', 'edit');
    await h.settled();
    expect(h.search().layout).toBe('colemak');
    // This router reads numbers as numbers; the app's keeps every value a string.
    expect(String(h.search().layer)).toBe('2');
    h.link.write('dvorak', 'open');
    await h.settled();
    expect(h.search().layer).toBeUndefined();
  });

  it('does not count the landing of its own write as navigation', async () => {
    const h = await routerHarness('qwerty');
    const before = h.link.revision?.();
    h.link.write('colemak', 'edit');
    await h.settled();
    await act(async () => {});
    expect(h.link.revision?.()).toBe(before);
    await h.follow('dvorak');
    await waitFor(() => expect(h.link.revision?.()).toBeGreaterThan(before ?? 0));
  });

  it('counts an outside replacement as navigation when an earlier write of the same address never landed', async () => {
    const h = await routerHarness('qwerty');
    h.link.write('qwerty', 'edit');
    await h.settled();
    await act(async () => {});
    const before = h.link.revision?.() ?? 0;
    await h.replace('qwerty');
    await waitFor(() => expect(h.link.revision?.()).toBeGreaterThan(before));
  });

  it('counts Back as navigation even when the reference it reaches is the one written last', async () => {
    const h = await routerHarness('qwerty');
    await h.follow('colemak');
    h.link.write('colemak', 'edit');
    await h.settled();
    const before = h.link.revision?.() ?? 0;
    await h.back();
    await waitFor(() => expect(h.link.revision?.()).toBeGreaterThan(before));
    expect(h.link.current()).toBe('qwerty');
  });

  it('drops a saved pick still reading when Back navigates, and keeps the entry Back reached', async () => {
    const h = await routerHarness('qwerty');
    await h.follow('colemak');
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...bundledLayout('dvorak')!, id: 'mine' }),
    );
    const session = createLayoutSession({
      storage: () => storage,
      drafts: webDrafts(null),
      link: h.link,
    });
    try {
      await waitFor(() => expect(session.getState().status).toBe('open'));
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const get = storage.get.bind(storage);
      vi.spyOn(storage, 'get').mockImplementation(async (collection, id) => {
        await held;
        return get(collection, id);
      });
      const picking = session.open('custom:mine');
      await h.back();
      release();
      await act(() => picking);
      await waitFor(() => expect(session.getState().status).toBe('open'));
      expect(h.link.current()).toBe('qwerty');
      expect(h.search().layout).toBe('qwerty');
    } finally {
      session.dispose();
    }
  });
});
