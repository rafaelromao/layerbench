import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { showLayer, shownLayer } from '../test/layers.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { renderRoute, testClient } from '../test/render.js';
import { setViewportWidth } from '../test/setup.js';

const swapButton = () => screen.getByRole('button', { name: 'Swap' });
const swap = (user: UserEvent) => user.click(swapButton());

/** The headings of the two cards, in reading order: which layout each is of, and which is first. */
const cards = () =>
  screen.getAllByRole('heading', { name: /^[AB]: / }).map((heading) => heading.textContent);

/** Compare at an address, once both sides are open. Nothing is scored unless a client answers. */
async function compare(search: string, opts: Parameters<typeof renderRoute>[1] = {}) {
  const page = renderRoute(`/compare?${search}`, {
    client: new RecordingClient(),
    storage: new MemoryStorage(),
    ...opts,
  });
  await screen.findByRole('group', { name: 'Layers of A' });
  await screen.findByRole('group', { name: 'Layers of B' });
  return page;
}

describe('Swap, in Compare', () => {
  it('puts Layout B before Layout A, and back', async () => {
    const user = userEvent.setup();
    await compare('layout=qwerty&b=graphite');
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);

    await swap(user);
    expect(cards()).toEqual(['B: Graphite', 'A: Qwerty']);

    await swap(user);
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);
  });

  it('changes nothing but the order: not a side, a number, a link or the address', async () => {
    const user = userEvent.setup();
    const { currentSearch } = await compare(
      'layout=magic-romak&b=graphite&layerA=1&corpus=en-general&sample=10000&heat=effort',
      { client: testClient() },
    );
    const table = await screen.findByRole('table', undefined, { timeout: 25_000 });
    const picked = (which: string) => screen.getByLabelText<HTMLSelectElement>(which).value;
    const leadsTo = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    const card = (which: 'A' | 'B') =>
      screen.getByRole('group', { name: `Layers of ${which}` }).closest('section') as HTMLElement;
    const legend = async () => {
      await user.click(screen.getByRole('button', { name: 'Legend' }));
      const popup = screen.getByRole('dialog', { name: 'Legend' });
      const lists = within(popup).getAllByRole('region', { name: /^Legend of / });
      const names = lists.map((list) => list.getAttribute('aria-label'));
      await user.click(within(popup).getByRole('button', { name: 'Close' }));
      return names;
    };
    const page = async () => ({
      pickers: [picked('Layout A'), picked('Layout B')],
      links: [leadsTo('Analyze A'), leadsTo('Analyze B')],
      address: currentSearch(),
      table: table.textContent,
      layers: [shownLayer('Layers of A'), shownLayer('Layers of B')],
      cards: [card('A').innerHTML, card('B').innerHTML],
      legend: await legend(),
    });
    const before = await page();
    expect(before.layers).toEqual(['Alpha 2', 'Base']);
    expect(before.legend).toEqual(['Legend of A: Magic Romak', 'Legend of B: Graphite']);

    await swap(user);
    expect(cards()).toEqual(['B: Graphite', 'A: Magic Romak']);
    expect(await page()).toEqual(before);
  }, 60_000);

  it('stays while a layout, a layer, the heat and the text are changed', async () => {
    const user = userEvent.setup();
    await compare('layout=qwerty&b=graphite');
    await swap(user);

    await user.selectOptions(screen.getByLabelText('Layout A'), 'magic-romak');
    await screen.findByRole('heading', { name: 'A: Magic Romak' });
    expect(cards()).toEqual(['B: Graphite', 'A: Magic Romak']);
    await showLayer(user, 'Alpha 2', 'Layers of A');
    await user.selectOptions(screen.getByLabelText('Heat'), 'sfb');
    await user.click(screen.getAllByRole('button', { name: /^pt, / })[0] as HTMLElement);
    expect(cards()).toEqual(['B: Graphite', 'A: Magic Romak']);
    expect(swapButton()).toHaveAttribute('aria-pressed', 'true');
  });

  it('can be pressed while both sides are being scored, and both finish', async () => {
    const user = userEvent.setup();
    const engine = testClient();
    const analyze = engine.analyze.bind(engine);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    engine.analyze = async (...args) => {
      await held;
      return analyze(...args);
    };
    await compare('layout=qwerty&b=graphite&corpus=en-general&sample=10000', { client: engine });
    await waitFor(() => expect(screen.getAllByText('analyzing…')).toHaveLength(2));

    await swap(user);
    release();
    await waitFor(() =>
      expect(screen.getAllByRole('list', { name: 'Summary metrics' })).toHaveLength(2),
    );
    expect(cards()).toEqual(['B: Graphite', 'A: Qwerty']);
  }, 60_000);

  it('moves a side that did not open too', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=no-such-layout&b=graphite', {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('no-such-layout');
    await screen.findByRole('group', { name: 'Layers of B' });

    await swap(user);
    expect(cards()).toEqual(['B: Graphite', 'A: no-such-layout']);
    expect(screen.getByRole('alert')).toHaveTextContent('no-such-layout');
  });

  it('keeps focus, and tells a screen reader whether the two are swapped', async () => {
    const user = userEvent.setup();
    await compare('layout=qwerty&b=graphite');
    expect(swapButton()).toHaveAttribute('aria-pressed', 'false');
    expect(swapButton()).toHaveAccessibleDescription('Show Layout B first');
    await swap(user);
    expect(swapButton()).toHaveFocus();
    expect(swapButton()).toHaveAttribute('aria-pressed', 'true');
    expect(swapButton()).toHaveAccessibleDescription('Show Layout A first');
  });

  it.each([
    ['right before Export at a desk', 1280, ['Heat', 'Swap', 'Export', 'words']],
    ['after what the heat measures on a phone', 412, ['Heat', 'Export', 'words', 'Swap']],
  ])('is %s', async (_where, width, order) => {
    setViewportWidth(width);
    await compare('layout=qwerty&b=graphite');
    const places: Record<string, HTMLElement> = {
      Heat: screen.getByLabelText('Heat'),
      Swap: swapButton(),
      Export: screen.getByRole('button', { name: 'Export image' }),
      words: screen.getByText(/^Usage: how often the key is pressed/),
    };
    const follows = (x: HTMLElement, y: HTMLElement) =>
      x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING;
    const inOrder = Object.keys(places).sort((x, y) =>
      follows(places[x] as HTMLElement, places[y] as HTMLElement) ? -1 : 1,
    );
    expect(inOrder).toEqual(order);
  });
});
