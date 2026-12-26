import * as core from '@layerbench/core';
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCommunitySource } from '../../community/community.js';
import { useSession } from '../../state/session.js';
import { branchWith } from '../../test/community.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import { qwertyAsWritten } from '../../test/qwerty.js';
import { LIBRARY, renderRoute } from '../../test/render.js';

/**
 * Each layout the Library lists is typed once, without the features left out of the ranking, and
 * stays the same object while it and those features do, so that the combos dialog on its card stays
 * open. These tests count the typings: a filter, the sort, a community list that arrives or a custom
 * layout read types no other layout again. Scoring types a layout of its own, through
 * `@layerbench/core/analysis`, which this spy does not see; with every board hidden nothing is drawn
 * or scored either.
 */
vi.mock('@layerbench/core', async (importOriginal) => {
  const original = await importOriginal<typeof core>();
  return {
    ...original,
    compileLayout: vi.fn(original.compileLayout),
    typedLayout: vi.fn(original.typedLayout),
  };
});

/** How many layouts the Library has typed since the test began. */
const typings = () => vi.mocked(core.typedLayout).mock.calls.length;
/** How many layouts the page has compiled since the test began. */
const compilings = () => vi.mocked(core.compileLayout).mock.calls.length;
const BUNDLED = core.BUNDLED_LAYOUTS.length;
/** Every board the filter has a box for, none left to list a layout on. */
const EVERY_BOARD = [...core.GEOMETRY_PRESET_IDS, 'custom'];

/**
 * Let one task pass inside `act`: the reads and renders a change sets off at once finish in it, so a
 * count taken after includes them. Work set off later than that would not be counted.
 */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/** A small layout of the test's own, under an id. */
const own = (id: string, name: string): core.Layout => ({ ...qwertyAsWritten(), id, name });

async function storageWith(...layouts: core.Layout[]): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
  for (const layout of layouts) {
    await storage.put('layouts', layout.id as string, core.toCanonicalJson(layout));
  }
  return storage;
}

beforeEach(() => {
  vi.mocked(core.typedLayout).mockClear();
  vi.mocked(core.compileLayout).mockClear();
  useSession.setState({
    librarySort: 'effort',
    hiddenBoards: EVERY_BOARD,
    hideBundled: false,
    hideCustom: false,
    hideCommunity: false,
    hiddenCategories: [],
    hiddenLanguages: [],
    libraryHeat: false,
  });
});

describe('the Library types each layout once', () => {
  it('compiles and types none again when a filter or the sort changes', async () => {
    renderRoute(LIBRARY, { storage: await storageWith(own('mine', 'Mine')) });
    await screen.findByText(/No layout is left by the choices/);
    // The custom layout read and typed: nothing more is on its way.
    await waitFor(() => expect(typings()).toBe(BUNDLED + 1));
    await settle();
    expect(typings()).toBe(BUNDLED + 1);
    const compiled = compilings();

    act(() => useSession.setState({ hiddenBoards: [...EVERY_BOARD].reverse() }));
    act(() => useSession.setState({ hiddenCategories: ['special'] }));
    act(() => useSession.setState({ hiddenLanguages: ['pt'] }));
    act(() => useSession.setState({ hideBundled: true }));
    act(() => useSession.setState({ hideCustom: true }));
    act(() => useSession.setState({ hideCommunity: true }));
    act(() => useSession.setState({ librarySort: 'name' }));
    await settle();
    expect(typings()).toBe(BUNDLED + 1);
    expect(compilings()).toBe(compiled);
  });

  it('types the community layouts that arrive, and no other again', async () => {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    // A community layout is read only with an author.
    const branch = branchWith({ ...own('night-owl', 'Night owl'), author: 'Someone else' });
    setCommunitySource(async (file) => {
      await arrived;
      return branch(file);
    });
    renderRoute(LIBRARY, { storage: new MemoryStorage() });
    await screen.findByText(/No layout is left by the choices/);
    await settle();
    expect(typings()).toBe(BUNDLED);

    await act(async () => arrive());
    await waitFor(() => expect(typings()).toBe(BUNDLED + 1));
    await settle();
    expect(typings()).toBe(BUNDLED + 1);
  });

  it('types a custom layout once it is read, and no other again', async () => {
    renderRoute(LIBRARY, { storage: await storageWith(own('mine', 'Mine')) });
    await screen.findByText(/No layout is left by the choices/);
    await waitFor(() => expect(typings()).toBe(BUNDLED + 1));
    await settle();
    expect(typings()).toBe(BUNDLED + 1);
  });
});
