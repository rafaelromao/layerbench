import { bundledLayout, type StorageAdapter, toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initGitHubSession, useGitHubSession } from '../auth/github-session.js';
import { useSession } from '../state/session.js';
import { fakeSync, syncingStorage } from '../test/fake-sync.js';
import { opened, session } from '../test/layout-session.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { qwertyAsWritten } from '../test/qwerty.js';
import { RecordingClient } from '../test/recording-client.js';
import {
  customInLink,
  LIBRARY,
  rankingSays,
  renderRoute,
  testClient,
  toastShown,
} from '../test/render.js';
import { twoBrowsers } from '../test/two-browsers.js';
import { seedVariant } from '../test/variants.js';

// Each test's own layouts alone are listed, and no variant is ranked.
beforeEach(() => {
  useSession.setState(useSession.getInitialState(), true);
  useSession.setState({ hideBundled: true, librarySort: 'name' });
});

/** A small layout of the test's own, saved as the custom layout `id`. */
async function saveOwn(storage: StorageAdapter, id: string, name: string, extra = {}) {
  await storage.put('layouts', id, toCanonicalJson({ ...qwertyAsWritten(), id, name, ...extra }));
}

/** Mine, a custom layout, with two variants: Looser, its own letters, and Wide, on another board. */
async function saveMineWithTwo(storage: StorageAdapter): Promise<void> {
  await saveOwn(storage, 'mine', 'Mine');
  const own = qwertyAsWritten();
  await seedVariant(storage, 'looser', { base: 'custom:mine', name: 'Looser', from: own });
  await seedVariant(storage, 'wide', {
    base: 'custom:mine',
    name: 'Wide',
    from: own,
    geometry: { preset: '3x6+3' },
    languages: ['es'],
  } as Parameters<typeof seedVariant>[2]);
}

async function mineWithTwo(): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
  await saveMineWithTwo(storage);
  return storage;
}

const headings = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
const card = (name: string) =>
  screen.getByRole('heading', { name, level: 3 }).closest('article') as HTMLElement;
const choice = (name: string) => screen.findByRole('combobox', { name: `Ranked for ${name}` });

describe('The card of a layout with variants', () => {
  it('says how many it has, and is of the layout itself until another is chosen', async () => {
    renderRoute(LIBRARY, { storage: await mineWithTwo() });
    const ranked = await choice('Mine');
    expect(headings()).toEqual(['Mine']);
    expect(card('Mine')).toHaveTextContent('2 variants');
    expect(
      within(ranked)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Mine', 'Looser', 'Wide']);
    expect(within(ranked).getByRole('option', { selected: true })).toHaveTextContent('Mine');
  }, 60_000);

  it('is of the one chosen: its name beside the layout’s, board, languages, numbers and Analyze', async () => {
    const user = userEvent.setup();
    const client = new RecordingClient(testClient(), true);
    const { currentSearch } = renderRoute(LIBRARY, { storage: await mineWithTwo(), client });
    await user.selectOptions(await choice('Mine'), 'Wide');

    await waitFor(() => expect(headings()).toEqual(['Wide']));
    const wide = card('Wide');
    expect(wide).toHaveTextContent('variant of Mine');
    expect(wide).toHaveTextContent('2 variants');
    expect(wide).toHaveTextContent('custom');
    expect(wide).toHaveTextContent('3x6+3');
    expect(wide).toHaveTextContent(/es −\d/);
    await rankingSays(/^Lower is better/, 30_000);
    expect(within(wide).getByText('Effort').parentElement).toHaveTextContent(/\d/);
    // The layouts scored are the one ranked first and the one chosen since, never the other.
    const scored = client.analyses.map((r) => (r.layout as { name: string }).name);
    expect(scored).not.toContain('Looser');

    await user.click(within(wide).getByRole('link', { name: 'Analyze Wide' }));
    await waitFor(async () => expect(await customInLink(currentSearch())).toBe('variant:wide'));
  }, 60_000);

  it('has nothing to say of variants where a layout has none', async () => {
    const storage = await mineWithTwo();
    await saveOwn(storage, 'plain', 'Plain');
    renderRoute(LIBRARY, { storage });
    await choice('Mine');
    expect(headings()).toEqual(['Mine', 'Plain']);
    expect(card('Plain')).not.toHaveTextContent('variant');
    expect(screen.getAllByRole('combobox', { name: /^Ranked for/ })).toHaveLength(1);
  }, 60_000);
});

describe('Choosing which one is ranked', () => {
  /** Mine and Plain, on Qwerty's letters, and a variant of Mine typed in Colemak's order. */
  async function mineAndPlain(): Promise<MemoryStorage> {
    const storage = await mineWithTwo();
    await saveOwn(storage, 'plain', 'Plain');
    await seedVariant(storage, 'better', { base: 'custom:mine', name: 'Zephyr', from: 'colemak' });
    return storage;
  }

  it('sorts by it, by name and by its numbers, and by the layout again once that is chosen', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: await mineAndPlain() });
    const ranked = await choice('Mine');
    expect(headings()).toEqual(['Mine', 'Plain']);
    await user.selectOptions(ranked, 'Zephyr');
    await waitFor(() => expect(headings()).toEqual(['Plain', 'Zephyr']));
    // The choice is still on the card, as it was, for the next one.
    expect(await choice('Mine')).toHaveValue('better');

    // Colemak's letters type with less effort than Qwerty's.
    await user.click(screen.getByRole('radio', { name: 'Effort' }));
    await rankingSays(/^Lower is better/, 30_000);
    await waitFor(() => expect(headings()).toEqual(['Zephyr', 'Plain']));

    await user.click(screen.getByRole('radio', { name: 'Name' }));
    await user.selectOptions(await choice('Mine'), 'Mine');
    await waitFor(() => expect(headings()).toEqual(['Mine', 'Plain']));
  }, 60_000);

  it('filters by it, counted once, and by the source of the layout it is of', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: await mineAndPlain() });
    await user.selectOptions(await choice('Mine'), 'Wide');
    await waitFor(() => expect(headings()).toEqual(['Plain', 'Wide']));

    await user.click(screen.getByRole('button', { name: 'Rank and filter' }));
    const dialog = screen.getByRole('dialog', { name: 'Rank and filter' });
    // Two layouts, as before: one on Wide's board and for Wide's language now.
    expect(within(dialog).getByRole('checkbox', { name: /^Custom layouts.*2/ })).toBeChecked();
    const board = within(dialog).getByRole('checkbox', { name: /^3×6 \+ 3 thumbs.*\(1\)$/ });
    await user.click(board);
    await waitFor(() => expect(headings()).toEqual(['Plain']));
    expect(screen.getByText(/of \d+ layouts, .*on the boards chosen/)).toBeInTheDocument();
    await user.click(board);
    await user.click(within(dialog).getByRole('checkbox', { name: /^Español/ }));
    await waitFor(() => expect(headings()).toEqual(['Plain']));
    await user.click(within(dialog).getByRole('checkbox', { name: /^Español/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: /^Custom layouts/ }));
    await waitFor(() => expect(headings()).toEqual([]));
  }, 60_000);

  it('is remembered in this browser alone, neither in the link nor in storage', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    const puts = vi.spyOn(storage, 'put');
    const first = renderRoute(LIBRARY, { storage });
    const link = first.currentSearch();
    await user.selectOptions(await choice('Mine'), 'Wide');
    await waitFor(() => expect(headings()).toEqual(['Wide']));
    expect(first.currentSearch()).toBe(link);
    expect(puts).not.toHaveBeenCalled();
    first.unmount();

    await useSession.persist.rehydrate();
    renderRoute(LIBRARY, { storage });
    expect(await choice('Mine')).toHaveValue('wide');
    await waitFor(() => expect(headings()).toEqual(['Wide']));
  }, 60_000);

  it('is one for each layout: of two, as when a layout gains another’s variants, the latest stays', async () => {
    useSession.setState({ rankedVariants: ['wide', 'of-another', 'looser'] });
    renderRoute(LIBRARY, { storage: await mineWithTwo() });
    await waitFor(() => expect(headings()).toEqual(['Looser']));
    // So with that one gone the card goes back to the layout, not to the choice before it.
    expect(useSession.getState().rankedVariants).toEqual(['of-another', 'looser']);
  }, 60_000);

  it('goes back to the layout once the variant is gone', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    const first = renderRoute(LIBRARY, { storage });
    await user.selectOptions(await choice('Mine'), 'Wide');
    await waitFor(() => expect(headings()).toEqual(['Wide']));
    first.unmount();
    await storage.delete('variants', 'wide');
    renderRoute(LIBRARY, { storage });
    await waitFor(() => expect(headings()).toEqual(['Mine']));
    await waitFor(() => expect(card('Mine')).toHaveTextContent('1 variant,'));
  }, 60_000);
});

describe('With a variant ranked, the actions of its card', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useGitHubSession.setState({ status: 'unknown', login: null, maintainer: false });
  });

  const PULL = 'https://github.com/rafaelromao/layerbench/pull/200';

  /** Signed in as a maintainer, on a sign-in server that keeps what it is asked to change. */
  async function maintaining(): Promise<Record<string, unknown>[]> {
    const sent: Record<string, unknown>[] = [];
    localStorage.setItem('layerbench:github-session', 'sealed');
    const reply = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/api/auth/maintain')) {
        sent.push(JSON.parse(String(init?.body)));
        return reply({ url: PULL });
      }
      return reply({
        available: true,
        clientId: 'Iv1.client',
        signedIn: true,
        login: 'you',
        maintainer: true,
        token: 'ghu_one',
        expiresAt: Date.now() + 3600_000,
      });
    });
    await initGitHubSession();
    return sent;
  }

  it('name the layout, and Bundle sends the layout, nothing of the variant', async () => {
    const user = userEvent.setup();
    const sent = await maintaining();
    const storage = await mineWithTwo();
    useSession.setState({ rankedVariants: ['wide'] });
    renderRoute(LIBRARY, { storage });
    await waitFor(() => expect(headings()).toEqual(['Wide']));

    await user.click(await within(card('Wide')).findByRole('button', { name: 'Bundle Mine' }));
    const dialog = screen.getByRole('dialog', { name: 'Bundle Mine' });
    expect(dialog).toHaveTextContent('adds Mine to the layouts');
    expect(dialog).not.toHaveTextContent('Wide');
    await user.click(within(dialog).getByRole('button', { name: 'Open the pull request' }));
    await within(dialog).findByRole('link', { name: PULL });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      target: { kind: 'custom', id: 'mine' },
      layout: { id: 'mine', name: 'Mine', geometry: { preset: '3x5+2' } },
    });
    expect(JSON.stringify(sent[0])).not.toMatch(/wide|looser|variant|3x6/i);
  }, 60_000);

  it('Delete from the Library names the layout that comes with the app', async () => {
    const user = userEvent.setup();
    const sent = await maintaining();
    const storage = new MemoryStorage();
    await seedVariant(storage, 'v', { base: 'aptv3', name: 'Mine alone', from: 'aptv3' });
    useSession.setState({ hideBundled: false, rankedVariants: ['v'] });
    renderRoute(LIBRARY, { storage });
    await screen.findByRole('heading', { name: 'Mine alone', level: 3 });
    const name = bundledLayout('aptv3')?.name;
    await user.click(
      await within(card('Mine alone')).findByRole('button', {
        name: `Delete ${name} from the Library`,
      }),
    );
    const dialog = screen.getByRole('dialog', { name: `Delete ${name}` });
    await user.click(within(dialog).getByRole('button', { name: 'Open the pull request' }));
    await within(dialog).findByRole('link', { name: PULL });
    expect(sent[0]).toMatchObject({ action: 'delete', target: { kind: 'bundled', id: 'aptv3' } });
  }, 60_000);

  it('Delete deletes the custom layout, and its variants with it, saying how many', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    await saveOwn(storage, 'plain', 'Plain');
    await seedVariant(storage, 'other', { base: 'custom:plain', name: 'Other' });
    useSession.setState({ rankedVariants: ['wide'] });
    renderRoute(LIBRARY, { storage });
    await waitFor(() => expect(headings()).toEqual(['Plain', 'Wide']));
    const asked = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const remove = () => within(card('Wide')).getByRole('button', { name: 'Delete Mine' });

    await user.click(remove());
    expect(asked).toHaveBeenLastCalledWith('Delete Mine and its 2 variants?');
    expect(await storage.list('variants')).toHaveLength(3);

    await user.click(remove());
    await toastShown(/^Deleted Mine and its 2 variants$/);
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['plain']);
    expect((await storage.list('variants')).map((e) => e.id)).toEqual(['other']);
    await waitFor(() => expect(headings()).toEqual(['Plain']));

    await user.click(within(card('Plain')).getByRole('button', { name: 'Delete Plain' }));
    expect(asked).toHaveBeenLastCalledWith('Delete Plain and its 1 variant?');
  }, 60_000);

  it('Delete goes by the variants there are when it is pressed, and leaves those moved to another layout', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    renderRoute(LIBRARY, { storage });
    await choice('Mine');
    // Renamed in another tab, which took its variants along: this page has not read the lists again.
    const { s } = session('custom:mine', { storage });
    await s.save({ ...(await opened(s)).layout, name: 'Ours' });
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(within(card('Mine')).getByRole('button', { name: 'Delete Mine' }));
    await waitFor(() => expect(asked).toHaveBeenLastCalledWith('Delete Mine?'));
    await toastShown(/^Deleted Mine$/);
    expect((await storage.list('variants')).map((v) => v.base)).toEqual([
      'custom:ours',
      'custom:ours',
    ]);
  }, 60_000);

  it('Delete deletes nothing while the account’s variants cannot be listed, and says why', async () => {
    const user = userEvent.setup();
    const listedWhole = (collection: string) => collection !== 'variants';
    const storage = syncingStorage(fakeSync({ listedWhole }));
    await saveOwn(storage, 'mine', 'Mine');
    renderRoute(LIBRARY, { storage });
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(await screen.findByRole('button', { name: 'Delete Mine' }));
    await toastShown(
      /^Mine was not deleted: your GitHub account did not say which variants it has/,
    );
    expect(asked).not.toHaveBeenCalled();
    expect(await storage.list('layouts')).toHaveLength(1);
  }, 60_000);

  it('Delete says which variants could not be deleted, which are kept', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    renderRoute(LIBRARY, { storage });
    await choice('Mine');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const remove = storage.delete.bind(storage);
    vi.spyOn(storage, 'delete').mockImplementation(async (collection, id) => {
      if (id === 'wide') throw new Error('changed since');
      return remove(collection, id);
    });
    await user.click(within(card('Mine')).getByRole('button', { name: 'Delete Mine' }));
    await toastShown(
      /^Deleted Mine, but not its variant Wide, which is still in the layout lists$/,
    );
    expect(await storage.list('layouts')).toEqual([]);
    expect((await storage.list('variants')).map((e) => e.id)).toEqual(['wide']);
  }, 60_000);

  it.each([
    ['listed', []],
    ['read, as it is ranked', ['wide']],
  ])(
    'Delete deletes nothing where another browser saved a variant since this page %s it, until it is seen',
    async (_what, rankedVariants) => {
      const user = userEvent.setup();
      const { account, laptop, phone } = twoBrowsers();
      await saveMineWithTwo(laptop.storage);
      useSession.setState({ rankedVariants });
      renderRoute(LIBRARY, { storage: phone.storage });
      const title = rankedVariants.length > 0 ? 'Wide' : 'Mine';
      await screen.findByRole('heading', { name: title, level: 3 });
      await seedVariant(laptop.storage, 'wide', { base: 'custom:mine', name: 'Wider' });

      const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
      await user.click(within(card(title)).getByRole('button', { name: 'Delete Mine' }));
      await toastShown(
        /^Mine was not deleted: a variant of it was saved since this page listed them/,
      );
      expect(asked).not.toHaveBeenCalled();
      expect(await account.list('layouts')).toHaveLength(1);
      expect(await account.list('variants')).toHaveLength(2);

      const now = rankedVariants.length > 0 ? 'Wider' : 'Mine';
      await waitFor(() =>
        expect(within(card(now)).getByRole('option', { name: /^Wider/ })).toBeInTheDocument(),
      );
      await user.click(within(card(now)).getByRole('button', { name: 'Delete Mine' }));
      await toastShown(/^Deleted Mine and its 2 variants$/);
      expect(await account.list('variants')).toEqual([]);
    },
    60_000,
  );

  it.each([
    ['edited', 'custom:mine', 'Mine'],
    ['moved with its layout, renamed', 'custom:ours', 'Ours'],
  ])(
    'Delete deletes a variant opened here once and since %s in another browser, listed as it is now',
    async (_how, base, name) => {
      const user = userEvent.setup();
      const { account, laptop, phone } = twoBrowsers();
      await saveMineWithTwo(laptop.storage);
      await phone.storage.get('variants', 'wide');
      if (name === 'Mine') await seedVariant(laptop.storage, 'wide', { base, name: 'Wider' });
      else {
        const { s } = session('custom:mine', { storage: laptop.storage });
        await s.save({ ...(await opened(s)).layout, name });
      }
      renderRoute(LIBRARY, { storage: phone.storage });
      await choice(name);
      const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
      await user.click(within(card(name)).getByRole('button', { name: `Delete ${name}` }));
      await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
      await toastShown(new RegExp(`^Deleted ${name} and its 2 variants$`));
      expect(await account.list('layouts')).toEqual([]);
      expect(await account.list('variants')).toEqual([]);
    },
    60_000,
  );

  it('Delete keeps a variant another browser saves while it is asked, and says so', async () => {
    const user = userEvent.setup();
    const { account, laptop, phone } = twoBrowsers();
    await saveMineWithTwo(laptop.storage);
    renderRoute(LIBRARY, { storage: phone.storage });
    await choice('Mine');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const remove = phone.storage.delete.bind(phone.storage);
    vi.spyOn(phone.storage, 'delete').mockImplementationOnce(async (...of) => {
      await seedVariant(laptop.storage, 'wide', { base: 'custom:mine', name: 'Wider' });
      return remove(...of);
    });
    await user.click(within(card('Mine')).getByRole('button', { name: 'Delete Mine' }));
    await toastShown(
      /^Deleted Mine, but not its variant Wide, which is still in the layout lists$/,
    );
    expect((await account.list('variants')).map((v) => v.name)).toEqual(['Wider']);
  }, 60_000);

  it('Delete leaves the variants alone where the layout could not be deleted', async () => {
    const user = userEvent.setup();
    const storage = await mineWithTwo();
    renderRoute(LIBRARY, { storage });
    await choice('Mine');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(storage, 'delete').mockRejectedValueOnce(new Error('changed since'));
    await user.click(within(card('Mine')).getByRole('button', { name: 'Delete Mine' }));
    await toastShown(/^Delete failed: changed since$/);
    expect(await storage.list('layouts')).toHaveLength(1);
    expect(await storage.list('variants')).toHaveLength(2);
  }, 60_000);
});

describe('The choice, when the layout changes', () => {
  it('stays with the layout renamed, and with the community’s one bundled', async () => {
    const storage = await mineWithTwo();
    await seedVariant(storage, 'v', { base: 'community:colemak', name: 'Of the community’s' });
    useSession.setState({ hideBundled: false, rankedVariants: ['wide', 'v'] });
    const { s } = session('custom:mine', { storage });
    await s.save({ ...(await opened(s)).layout, name: 'Ours' });
    renderRoute(LIBRARY, { storage });
    expect(await choice('Ours')).toHaveValue('wide');
    expect(await choice('Colemak')).toHaveValue('v');
    expect(card('Wide')).toHaveTextContent('variant of Ours');
    expect(card('Of the community’s')).toHaveTextContent('variant of Colemak');
  }, 60_000);
});
