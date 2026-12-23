import type { StorageAdapter } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCommunitySource, useCommunity } from '../community/community.js';
import { bar, carried, freshStorage, key, seed } from '../test/analyze-editing.js';
import { branchWith, communityDoc } from '../test/community.js';
import { opened, session } from '../test/layout-session.js';
import { openSettings, renderRoute } from '../test/render.js';
import { seedVariant } from '../test/variants.js';
import { moveVariants } from '../variants/variants.js';

const side = (which: 'A' | 'B') => screen.getByRole('combobox', { name: `Layout ${which}` });

describe('Variants in Compare', () => {
  it('are listed after their layouts on both sides, and compared like any layout', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser', from: 'colemak' });
    const { currentSearch } = renderRoute('/compare?layout=qwerty&b=dvorak&sample=1000', {
      storage,
    });
    await screen.findByRole('combobox', { name: 'Layout A' });
    for (const which of ['A', 'B'] as const) {
      const option = await within(side(which)).findByRole('option', { name: 'Looser (of Qwerty)' });
      expect(option.previousElementSibling).toHaveTextContent('Qwerty');
    }

    await user.selectOptions(side('A'), 'Looser (of Qwerty)');
    await waitFor(() => expect(side('A')).toHaveValue('variant:v'));
    expect(currentSearch()).toContain(encodeURIComponent('variant:v'));
    // It is opened and scored, against Dvorak.
    await screen.findByRole('columnheader', { name: /Looser/ }, { timeout: 25_000 });
    expect(screen.queryByRole('alert')).toBeNull();

    await user.selectOptions(side('B'), 'Looser (of Qwerty)');
    await waitFor(() => expect(side('B')).toHaveValue('variant:v'));
  }, 60_000);

  it('names a variant a link carries whole as that variant', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { currentSearch, push } = renderRoute('/analyze?layout=variant%3Av&sample=1000', {
      storage,
    });
    await waitFor(async () => expect((await carried(currentSearch()))?.id).toBe('variant:v'));
    const ref = new URLSearchParams(currentSearch()).get('layout') as string;
    push(`/compare?layout=${encodeURIComponent(ref)}&b=qwerty&sample=1000`);
    await waitFor(() => expect(side('A')).toHaveValue('variant:v'), { timeout: 25_000 });
  }, 60_000);
});

describe('Compare on a variant in Analyze', () => {
  /** Analyze on `ref`, in `storage`, once its first analysis is in. */
  async function analyze(ref: string, storage: StorageAdapter, historyEntries?: string[]) {
    const route = renderRoute(
      `/analyze?layout=${encodeURIComponent(ref)}&corpus=en-general&sample=1000`,
      { storage, ...(historyEntries && { historyEntries }) },
    );
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    return { ...route, user: userEvent.setup() };
  }
  afterEach(() => vi.restoreAllMocks());

  const compare = () => within(bar()).getByRole('button', { name: 'Compare' });
  /** Compare open, once both of its layouts are: what each side is picked as. */
  async function compared(): Promise<{ a: string; b: string }> {
    for (const of of ['A', 'B'])
      await screen.findByRole('group', { name: `Layers of ${of}` }, { timeout: 25_000 });
    const picked = (which: 'A' | 'B') => (side(which) as HTMLSelectElement).value;
    return { a: picked('A'), b: picked('B') };
  }

  it('opens it beside its base', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'colemak', name: 'Looser', from: 'colemak' });
    const { user } = await analyze('variant:v', storage);
    await user.click(compare());
    expect(await compared()).toEqual({ a: 'variant:v', b: 'colemak' });
  }, 60_000);

  it('opens it as edited beside its base as saved', async () => {
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user, currentSearch } = await analyze('variant:v', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await screen.findByText('unsaved');
    await user.click(compare());
    expect((await compared()).b).toBe('custom:mine');
    const edited = await carried(currentSearch());
    expect(edited?.id).toBe('variant:v');
    expect(JSON.stringify(edited)).toContain('ç');
  }, 60_000);

  it('opens it beside the layout it is of by now, renamed in another tab since', async () => {
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    const { s } = session('custom:mine', { storage });
    await s.save({ ...(await opened(s)).layout, name: 'Ours' });
    await user.click(compare());
    expect(await compared()).toEqual({ a: 'variant:v', b: 'custom:ours' });
    expect(screen.queryByRole('alert')).toBeNull();
  }, 60_000);

  it('opens it beside the community layout its base was proposed as, merged since', async () => {
    // Accepted only after this tab has read the community's list, which it does once a load.
    let branch = branchWith();
    setCommunitySource((file) => branch(file));
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    await waitFor(() => expect(useCommunity.getState().status).toBe('read'));
    branch = branchWith(communityDoc('breeze', 'Breeze'));
    await moveVariants(storage, 'custom:mine', 'community:breeze');
    await storage.delete('layouts', 'mine');
    await user.click(compare());
    expect(await compared()).toEqual({ a: 'variant:v', b: 'community:breeze' });
  }, 60_000);

  it.each([
    ['a layout that comes with the app', 'colemak', 'colemak'],
    ['a community layout', 'community:breeze', 'community:breeze'],
    ['a community layout that comes with the app now', 'community:colemak', 'colemak'],
  ])(
    'opens one of %s beside it, waiting for no list of what is stored',
    async (_of, base, b) => {
      setCommunitySource(branchWith(communityDoc('breeze', 'Breeze')));
      const storage = freshStorage();
      await seedVariant(storage, 'v', { base, name: 'Looser' });
      const { user, currentSearch, currentPath } = await analyze('variant:v', storage);
      const list = vi.spyOn(storage, 'list').mockReturnValue(new Promise(() => {}));
      await user.click(compare());
      await waitFor(() => expect(currentPath()).toBe('/compare'));
      expect(new URLSearchParams(currentSearch()).get('b')).toBe(b);
      list.mockRestore();
    },
    60_000,
  );

  it('opens it beside Qwerty where its base is gone from the Library', async () => {
    setCommunitySource(branchWith());
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:gone', name: 'Lost', from: 'colemak' });
    const { user } = await analyze('variant:v', storage);
    await user.click(compare());
    expect(await compared()).toEqual({ a: 'variant:v', b: 'qwerty' });
    expect(screen.queryByRole('alert')).toBeNull();
  }, 60_000);

  it('opens it beside Qwerty where its base was deleted since, and it with that', async () => {
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Lost', from: 'colemak' });
    const { user, currentSearch } = await analyze('variant:v', storage);
    await storage.delete('variants', 'v');
    await storage.delete('layouts', 'mine');
    await user.click(compare());
    expect((await compared()).b).toBe('qwerty');
    expect((await carried(currentSearch()))?.name).toBe('Lost');
    expect(screen.queryByRole('alert')).toBeNull();
  }, 60_000);

  it('opens it beside the base it had when opened where storage gives no list', async () => {
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    await within(bar()).findByRole('option', { name: 'Looser (of Mine)' });
    vi.spyOn(storage, 'list')
      .mockRejectedValueOnce(new Error('no list'))
      .mockRejectedValueOnce(new Error('no list'));
    await user.click(compare());
    expect(await compared()).toEqual({ a: 'variant:v', b: 'custom:mine' });
  }, 60_000);

  /** Storage that answers no list from now on until it is told to: what tells it. */
  function holdLists(storage: StorageAdapter): () => void {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const listed = storage.list.bind(storage);
    vi.spyOn(storage, 'list').mockImplementation(async (collection) => {
      await held;
      return listed(collection);
    });
    return release;
  }

  it('opens it with an edit made while its base was looked up', async () => {
    const storage = freshStorage();
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user, currentPath, currentSearch } = await analyze('variant:v', storage);
    const release = holdLists(storage);
    await user.click(compare());
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await screen.findByText('unsaved');
    expect(currentPath()).toBe('/analyze');
    release();
    expect((await compared()).b).toBe('custom:mine');
    expect(JSON.stringify(await carried(currentSearch()))).toContain('ç');
  }, 60_000);

  it.each(['Back was pressed', 'another text was chosen'])(
    'opens nothing where %s while its base was looked up',
    async (what) => {
      const storage = freshStorage();
      await seed(storage, 'colemak', 'mine', { name: 'Mine' });
      await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
      const on = (ref: string) => `/analyze?layout=${ref}&corpus=en-general&sample=1000`;
      const { user, back, currentPath, currentSearch } = await analyze('variant:v', storage, [
        on('dvorak'),
        on('variant%3Av'),
      ]);
      const now = () => new URLSearchParams(currentSearch());
      const release = holdLists(storage);
      await user.click(compare());
      expect(storage.list).toHaveBeenCalled();
      if (what === 'Back was pressed') {
        back();
        await waitFor(() => expect(now().get('layout')).toBe('dvorak'));
      } else {
        const settings = await openSettings();
        await user.selectOptions(within(settings).getByLabelText('Corpus'), 'pt-br-general');
        await waitFor(() => expect(now().get('corpus')).toBe('pt-br-general'));
      }
      release();
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(currentPath()).toBe('/analyze');
    },
    60_000,
  );

  it.each(['colemak', 'custom:mine'])(
    'still opens %s, which is no variant, beside Qwerty',
    async (ref) => {
      const storage = freshStorage();
      await seed(storage, 'colemak', 'mine', { name: 'Mine' });
      await seedVariant(storage, 'v', { base: ref, name: 'Looser' });
      const { user } = await analyze(ref, storage);
      await user.click(compare());
      expect(await compared()).toEqual({ a: ref, b: 'qwerty' });
    },
    60_000,
  );
});
