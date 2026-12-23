import { toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '../state/session.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { qwertyAsWritten } from '../test/qwerty.js';
import { RecordingClient } from '../test/recording-client.js';
import { customInLink, LIBRARY, rankingSays, renderRoute, testClient } from '../test/render.js';
import { seedVariant } from '../test/variants.js';

// Each test's own layouts alone are listed, and no variant is ranked.
beforeEach(() => {
  useSession.setState(useSession.getInitialState(), true);
  useSession.setState({ hideBundled: true, librarySort: 'name' });
});

/** A small layout of the test's own, saved as the custom layout `id`. */
async function saveOwn(storage: MemoryStorage, id: string, name: string, extra = {}) {
  await storage.put('layouts', id, toCanonicalJson({ ...qwertyAsWritten(), id, name, ...extra }));
}

/** Mine, a custom layout, with two variants: Looser, its own letters, and Wide, on another board. */
async function mineWithTwo(): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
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
  /** Mine and Plain, on Qwerty's letters, and a variant of Mine typed in Dvorak's order. */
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
