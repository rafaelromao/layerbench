import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { useSession } from '../state/session.js';
import {
  freshStorage,
  inspector,
  key,
  openComboEdit,
  openEdit,
  openMagicRomak,
  svgKey,
} from '../test/analyze-editing.js';
import { renderRoute, testClient } from '../test/render.js';
import { setPointerKind, setViewportWidth } from '../test/setup.js';

const follows = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The Board card, and the two parts of it the editor goes between on a phone. */
const card = () => screen.getByRole('region', { name: 'Board' });
const boardArea = () => document.querySelector('.lb-board-area') as Element;
const summary = () => within(card()).getByRole('region', { name: 'Summary' });

describe('Analyze on a phone, with a key selected', () => {
  beforeEach(() => {
    setPointerKind('touch');
    setViewportWidth(390);
  });

  it("puts the key's editor under the board, above the Summary", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    const editor = await inspector('LHM');
    expect(card()).toContainElement(editor);
    expect(follows(boardArea(), editor)).toBe(true);
    expect(boardArea()).not.toContainElement(editor);
    expect(follows(editor, summary())).toBe(true);
  }, 60_000);

  it('puts the editor of a combo there too', async () => {
    const user = userEvent.setup();
    await openComboEdit();
    await user.click(screen.getByRole('tab', { name: 'Combos' }));
    await user.click(screen.getByRole('button', { name: 'Edit LHR+LHM' }));
    const editor = await screen.findByRole('group', { name: /^Edit combo/ });
    expect(follows(boardArea(), editor)).toBe(true);
    expect(follows(editor, summary())).toBe(true);
  }, 60_000);

  it('puts what several keys can do there too, and keeps it with the board folded', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await user.keyboard('{Shift>}');
    await user.click(key('Key LHI: f'));
    await user.keyboard('{/Shift}');
    const editor = await screen.findByRole('group', { name: 'Edit 2 keys' });
    expect(follows(boardArea(), editor)).toBe(true);
    expect(follows(editor, summary())).toBe(true);

    await user.click(within(card()).getByRole('button', { name: 'Board' }));
    expect(boardArea()).not.toBeVisible();
    expect(editor).toBeVisible();
  }, 60_000);

  it("opens the key's numbers in a popup, by a button of the Summary, and has none on the page", async () => {
    // Folded at a desk, in this browser: the popup is not.
    useSession.setState({ collapsedGroups: ['analyze.keyNumbers'] });
    const user = userEvent.setup();
    await openMagicRomak();
    expect(screen.queryByRole('button', { name: 'Key Numbers' })).toBeNull();
    await user.click(svgKey('R0'));
    // With the metrics, and not among what edits the key.
    const button = await within(summary()).findByRole('button', { name: 'Key Numbers' });
    expect(within(await inspector('R0')).queryByRole('button', { name: 'Key Numbers' })).toBeNull();
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('region', { name: 'Key Numbers' })).toBeNull();
    expect(screen.queryByRole('list', { name: /^Parts of / })).toBeNull();

    await user.click(button);
    const popup = await screen.findByRole('dialog', { name: /^Key metrics/ });
    expect(within(popup).getByRole('heading', { name: /\(R0\) on Alpha 1/ })).toBeInTheDocument();
    expect(within(popup).getByText(/of the presses/)).toBeVisible();
    expect(within(popup).getByRole('link', { name: /^Help on / })).toBeInTheDocument();
    const parts = within(popup).getByRole('list', { name: 'Parts of R0 on Alpha 1' });
    expect(within(parts).getByText('Effort')).toBeVisible();
    expect(within(popup).getByRole('button', { name: /^Every number/ })).toBeInTheDocument();
    expect(await within(popup).findByText('Pressed for:')).toBeVisible();

    // Closed, the key is still being edited.
    await user.click(within(popup).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /^Key metrics/ })).toBeNull();
    expect(await inspector('R0')).toBeInTheDocument();
  }, 60_000);

  it('keeps the button with the Summary folded', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await user.click(within(summary()).getByRole('button', { name: 'Summary' }));
    await user.click(within(summary()).getByRole('button', { name: 'Key Numbers' }));
    expect(await screen.findByRole('dialog', { name: /^Key metrics/ })).toBeInTheDocument();
  }, 60_000);

  it('has no button before there are numbers to show', async () => {
    const user = userEvent.setup();
    const client = testClient();
    // The first analysis never ends.
    vi.spyOn(client, 'analyze').mockImplementation(() => new Promise(() => {}));
    renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=20000', {
      client,
      storage: freshStorage(),
    });
    await user.click(await screen.findByRole('button', { name: /^Key LHM: d/ }));
    expect(await inspector('LHM')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Key Numbers' })).toBeNull();
  }, 60_000);

  it('has no button for the numbers of one key while several are selected', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    expect(await screen.findByRole('button', { name: 'Key Numbers' })).toBeInTheDocument();
    await user.keyboard('{Shift>}');
    await user.click(key('Key LHI: f'));
    await user.keyboard('{/Shift}');
    expect(await screen.findByRole('group', { name: 'Edit 2 keys' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Key Numbers' })).toBeNull();
  }, 60_000);

  it('keeps the key selected when Escape is pressed in the popup', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await user.click(await screen.findByRole('button', { name: 'Key Numbers' }));
    const popup = await screen.findByRole('dialog', { name: /^Key metrics/ });
    expect(within(popup).getByRole('button', { name: 'Close' })).toHaveFocus();
    // The browser closes the dialog, which jsdom does not; the editor under it has an Escape of its
    // own, which puts the key away, and must not hear this one.
    await user.keyboard('{Escape}');
    expect(await inspector('LHM')).toBeInTheDocument();
  }, 60_000);

  it('stays open under the board of what a layer key was pressed for', async () => {
    const user = userEvent.setup();
    await openMagicRomak();
    await user.click(svgKey('R0'));
    await user.click(await screen.findByRole('button', { name: 'Key Numbers' }));
    const popup = await screen.findByRole('dialog', { name: /^Key metrics/ });
    await user.click(await within(popup).findByRole('button', { name: / board$/ }));
    const next = await screen.findByRole('dialog', { name: /pressed for/ });
    await user.click(within(next).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /pressed for/ })).toBeNull();
    expect(screen.getByRole('dialog', { name: /^Key metrics/ })).toBeInTheDocument();
  }, 60_000);

  /** Tap the first n-gram of the first number that lists any, in LHM's popup. */
  async function tapNgram(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Key Numbers' }));
    const popup = await screen.findByRole('dialog', { name: /^Key metrics/ });
    const parts = within(popup).getByRole('list', { name: /^Parts of LHM on / });
    await user.click((await within(parts).findAllByRole('button', { expanded: false }))[0]);
    const ngram = within(within(parts).getByRole('list', { name: / through LHM on / }))
      .getAllByRole('button')
      .find((b) => !b.hasAttribute('aria-haspopup')) as HTMLElement;
    await user.click(ngram);
  }
  const outlined = () => document.querySelectorAll('#kb-analyze .lb-key-highlight').length;

  it('closes for an n-gram tapped in it, outlined on the board, which comes into view', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    expect(outlined()).toBe(0);
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    onTestFinished(() => scrolled.mockRestore());

    await tapNgram(user);
    expect(screen.queryByRole('dialog', { name: /^Key metrics/ })).toBeNull();
    expect(outlined()).toBeGreaterThan(0);
    expect(scrolled.mock.contexts.at(-1)).toBe(boardArea());
    expect(await inspector('LHM')).toBeInTheDocument();
  }, 60_000);

  it('outlines the n-gram in place of a word shown on the board', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await user.type(screen.getByLabelText('How is this typed?'), 'casa');
    const word = await screen.findByRole('button', { name: /Pause|Play/ });
    expect(word).toBeInTheDocument();

    await tapNgram(user);
    expect(outlined()).toBeGreaterThan(0);
  }, 60_000);

  it('unfolds the board to outline the n-gram on it', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await user.click(within(card()).getByRole('button', { name: 'Board' }));
    expect(boardArea()).not.toBeVisible();

    await tapNgram(user);
    expect(boardArea()).toBeVisible();
    expect(outlined()).toBeGreaterThan(0);
  }, 60_000);

  it('opens what a layer key was pressed for from a pair in the popup, in its place', async () => {
    const user = userEvent.setup();
    await openMagicRomak();
    await user.click(svgKey('R0'));
    await user.click(await screen.findByRole('button', { name: 'Key Numbers' }));
    const popup = await screen.findByRole('dialog', { name: /^Key metrics/ });
    await user.click(within(popup).getByRole('button', { name: /^Every number/ }));
    const parts = within(popup).getByRole('list', { name: /^Parts of R0 on / });
    await within(parts).findAllByRole('button', { expanded: false });
    let pair: HTMLElement | undefined;
    for (const part of within(parts).getAllByRole('button', { expanded: false })) {
      await user.click(part);
      pair = within(parts)
        .queryAllByRole('list', { name: / through / })
        .flatMap((list) => within(list).queryAllByRole('button'))
        .find((b) => b.getAttribute('aria-haspopup') === 'dialog');
      if (pair) break;
    }
    expect(pair, 'a pair that ends on the layer key').toBeDefined();
    await user.click(pair as HTMLElement);
    expect(screen.queryByRole('dialog', { name: /^Key metrics/ })).toBeNull();
    const breakdown = screen.getByRole('dialog', { name: new RegExp(`^${pair?.textContent}`) });
    expect(within(breakdown).getByRole('list', { name: 'Keys pressed next' })).toBeInTheDocument();
  }, 60_000);
});

describe('Analyze, as wide as a tablet', () => {
  it.each([
    [820, true],
    [1023, true],
    [1024, false],
  ])(
    'at %ipx has the editor in the card: %s',
    async (width, inCard) => {
      setViewportWidth(width);
      const user = userEvent.setup();
      await openEdit();
      await user.click(key('Key LHM: d'));
      const editor = await inspector('LHM');
      expect(card().contains(editor)).toBe(inCard);
      expect(screen.queryAllByRole('button', { name: 'Key Numbers' })).toHaveLength(inCard ? 1 : 0);
      expect(screen.queryAllByRole('region', { name: 'Key Numbers' })).toHaveLength(inCard ? 0 : 1);
    },
    60_000,
  );
});

describe('Analyze at a desk, with a key selected', () => {
  it("has the editor, the key's numbers and the Summary after the board, each in a card of its own", async () => {
    const user = userEvent.setup();
    await openEdit();
    const summary = screen.getByRole('region', { name: 'Summary' });
    // With nothing selected, nothing stands in for the editor: the board and the Summary are all.
    const grid = card().parentElement as HTMLElement;
    expect(grid).toContainElement(summary);
    expect(grid.children).toHaveLength(2);
    expect(within(grid).queryByText(/to edit it/)).toBeNull();
    await user.click(key('Key LHM: d'));
    const editor = await inspector('LHM');
    expect(card()).not.toContainElement(editor);
    const numbers = await screen.findByRole('region', { name: 'Key Numbers' });
    expect(follows(boardArea(), numbers)).toBe(true);
    expect(card()).not.toContainElement(numbers);
    expect(summary).not.toContainElement(numbers);
    expect(follows(editor, numbers)).toBe(true);
    expect(follows(numbers, summary)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Key Numbers' })).toBeNull();
  }, 60_000);
});
