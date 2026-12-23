import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const finger = (x: number, y = 10) => ({ clientX: x, clientY: y });

/** A quick swipe of one finger over an element, by default to the left. */
function swipe(el: Element, from = 300, to = 100): void {
  fireEvent.touchStart(el, { touches: [finger(from)] });
  fireEvent.touchEnd(el, { touches: [], changedTouches: [finger(to)] });
}

const heading = (which: 'A' | 'B') =>
  screen.getByRole('heading', { name: new RegExp(`^${which}: `) });
const board = (which: 'A' | 'B') => document.getElementById(`kb-${which}`) as HTMLElement;

describe('A swipe over the layouts, on a phone', () => {
  beforeEach(() => setViewportWidth(412));

  it('swaps the two, to the left or to the right, from any part of a card but its layers', async () => {
    await compare('layout=qwerty&b=graphite');
    swipe(heading('A'));
    expect(cards()).toEqual(['B: Graphite', 'A: Qwerty']);
    expect(swapButton()).toHaveAttribute('aria-pressed', 'true');
    swipe(heading('A'), 100, 300);
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);

    swipe(screen.getAllByRole('button', { name: 'Summary' })[1] as HTMLElement);
    expect(cards()).toEqual(['B: Graphite', 'A: Qwerty']);
  });

  it('swaps from the board of a layout with one layer, which has none to turn', async () => {
    await compare('layout=qwerty&b=graphite');
    swipe(board('A'));
    expect(cards()).toEqual(['B: Graphite', 'A: Qwerty']);
  });

  it('turns the layers of a layout that has more, and never swaps from there', async () => {
    await compare('layout=magic-romak&b=graphite');
    const layers = ['Alpha 1', 'Alpha 2', 'Ç extension', 'Numbers', 'Symbols'];
    // Past the first and the last layer there is nothing to turn to, and still no swap.
    swipe(board('A'), 100, 300);
    expect(shownLayer('Layers of A')).toBe('Alpha 1');
    for (const next of [...layers.slice(1), 'Symbols']) {
      swipe(board('A'));
      await waitFor(() => expect(shownLayer('Layers of A')).toBe(next));
    }
    swipe(screen.getByRole('group', { name: 'Layers of A' }));
    expect(shownLayer('Layers of A')).toBe('Symbols');
    expect(cards()).toEqual(['A: Magic Romak', 'B: Graphite']);
  });

  it('is no tap, short move, vertical or slow one, nor a touch the browser took over', async () => {
    await compare('layout=qwerty&b=graphite');
    const on = heading('A');
    swipe(on, 200, 200);
    swipe(on, 200, 170);
    fireEvent.touchStart(on, { touches: [finger(200, 10)] });
    fireEvent.touchEnd(on, { touches: [], changedTouches: [finger(120, 200)] });
    fireEvent.touchStart(on, { touches: [finger(300)] });
    fireEvent.touchCancel(on);
    fireEvent.touchEnd(on, { touches: [], changedTouches: [finger(100)] });
    // A trackpad in a narrow window scrolls sideways; it is no finger.
    fireEvent.wheel(on, { deltaX: 80, deltaY: 0 });

    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    fireEvent.touchStart(on, { touches: [finger(300)] });
    clock.mockReturnValue(2500);
    fireEvent.touchEnd(on, { touches: [], changedTouches: [finger(100)] });
    clock.mockRestore();
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);
  });

  it('is one finger: not one on each card, nor one beside a board that turns its layers', async () => {
    await compare('layout=qwerty&b=magic-romak');
    // Two fingers that move together, one on A and the other anywhere, and the order they lift in.
    for (const other of [heading('B'), board('B'), document.body]) {
      for (const liftsFirst of ['A', 'other']) {
        const on = heading('A');
        fireEvent.touchStart(on, { touches: [finger(300)] });
        fireEvent.touchStart(other, { touches: [finger(300), finger(300, 400)] });
        fireEvent.touchMove(on, { touches: [finger(100), finger(100, 400)] });
        fireEvent.touchMove(other, { touches: [finger(100), finger(100, 400)] });
        if (liftsFirst === 'A') {
          fireEvent.touchEnd(on, { touches: [finger(100, 400)], changedTouches: [finger(100)] });
          fireEvent.touchEnd(other, { touches: [], changedTouches: [finger(100, 400)] });
        } else {
          fireEvent.touchEnd(other, { touches: [finger(100)], changedTouches: [finger(100, 400)] });
          fireEvent.touchEnd(on, { touches: [], changedTouches: [finger(100)] });
        }
        expect(cards()).toEqual(['A: Qwerty', 'B: Magic Romak']);
      }
    }
    expect(shownLayer('Layers of B')).toBe('Alpha 1');
  });

  it('is not the finger that pans a board, nor one that pans a page zoomed in', async () => {
    await compare('layout=qwerty&b=graphite');
    const box = board('A').closest('.lb-board-scroll') as HTMLElement;
    fireEvent.touchStart(board('A'), { touches: [finger(300)] });
    fireEvent.scroll(box);
    fireEvent.touchEnd(board('A'), { touches: [], changedTouches: [finger(100)] });
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);

    vi.stubGlobal('visualViewport', { scale: 2 });
    swipe(heading('A'));
    vi.unstubAllGlobals();
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);
  });

  it('is not one in a popup opened from a card', async () => {
    const user = userEvent.setup();
    await compare('layout=qwerty&b=t-34');
    await user.click(await screen.findByRole('button', { name: /more combos on Base/ }));
    const popup = screen.getByRole('dialog');
    // It is over the page, not in the board it was opened from, but React tells the card of it.
    expect(popup.closest('[data-turns-layers]')).toBeNull();
    swipe(within(popup).getAllByRole('figure')[0] as HTMLElement);
    expect(cards()).toEqual(['A: Qwerty', 'B: T-34']);
  });

  it('does not swap at a desk, where the button does', async () => {
    setViewportWidth(1024);
    await compare('layout=qwerty&b=graphite');
    swipe(heading('A'));
    expect(cards()).toEqual(['A: Qwerty', 'B: Graphite']);
  });
});
