import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { freshStorage, inspector, key, openEdit } from '../test/analyze-editing.js';
import { openLegend, showLayer } from '../test/layers.js';
import { renderRoute } from '../test/render.js';
import { setViewportWidth } from '../test/setup.js';

const follows = (a: Node, b: Node) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Analyze: the Board tab and the board’s card', () => {
  it('puts tabs and word tools above the board, with one Summary and history below', async () => {
    await openEdit();
    const panel = screen.getByRole('tabpanel', { name: 'Board' });
    const card = screen.getByRole('region', { name: 'Board' });
    const hint = within(panel).getByRole('region', { name: 'Key' });
    expect(hint).toHaveTextContent(/Tap or click a key on the board to edit it/);
    const word = within(panel).getByRole('region', { name: 'A word, typed' });
    expect(word).toContainElement(screen.getByLabelText('How is this typed?'));
    expect(follows(hint, word)).toBe(true);
    expect(follows(word, card)).toBe(true);

    expect(within(card).getByRole('button', { name: 'Legend' })).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(card).not.toContainElement(summary);
    expect(follows(card, summary)).toBe(true);
    expect(within(summary).getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(within(summary).getByRole('button', { name: 'Redo' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Legend' })).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Legend' })).toBeNull();
    expect(screen.getAllByRole('region', { name: 'Summary' })).toHaveLength(1);
  }, 60_000);

  it('suggests English words to type in A word, typed, a capital and a symbol among them', async () => {
    await openEdit();
    const field = screen.getByLabelText('How is this typed?');
    const examples = (field.getAttribute('placeholder') ?? '').split(' · ');

    // English words: letters a to z and an apostrophe, no accent and no other alphabet.
    expect.soft(examples.length).toBeGreaterThanOrEqual(3);
    for (const word of examples) expect.soft(word).toMatch(/^[A-Za-z]+(?:'[A-Za-z]+)?$/);

    // Still worth playing on the board: a word that takes Shift, and one that reaches a symbol.
    expect(examples.some((word) => /[A-Z]/.test(word))).toBe(true);
    expect(examples.some((word) => /\P{L}/u.test(word))).toBe(true);
  }, 60_000);

  it('opens the Legend as a popup by its button, closed until then, and starts the Summary open', async () => {
    const user = userEvent.setup();
    await openEdit();
    const card = screen.getByRole('region', { name: 'Board' });

    // A button that opens a dialog, not a heading that folds: nothing of it is on the page, folded
    // or not, until it is opened.
    const legend = within(card).getByRole('button', { name: 'Legend' });
    expect(legend).toHaveAttribute('aria-haspopup', 'dialog');
    expect(legend).not.toHaveAttribute('aria-expanded');
    // In the row of the Board heading, which has room, not in the row of the Heat choice.
    expect(legend.closest('div.flex-wrap')).toContainElement(
      within(card).getByRole('button', { name: 'Board' }),
    );
    expect(legend.closest('div.flex-wrap')).not.toContainElement(
      within(card).getByLabelText('Heat'),
    );
    expect(screen.queryByRole('dialog', { name: 'Legend' })).toBeNull();
    expect(screen.queryByText(/fits its label/)).toBeNull();

    await user.click(legend);
    const popup = await screen.findByRole('dialog', { name: 'Legend' });
    // Qwerty's keys all fit their labels, which is what the legend says.
    expect(within(popup).getByText(/fits its label/)).toBeInTheDocument();
    await user.click(within(popup).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Legend' })).toBeNull();

    expect(screen.getByRole('button', { name: 'Summary' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  }, 60_000);

  it('opens the editor after the board without replacing the Key hint, then the key’s numbers and the Summary', async () => {
    const user = userEvent.setup();
    await openEdit();
    const panel = screen.getByRole('tabpanel', { name: 'Board' });
    const card = screen.getByRole('region', { name: 'Board' });
    expect(screen.queryByRole('group', { name: /^Edit / })).toBeNull();

    await user.click(key('Key LHM: d'));
    const editor = await inspector('LHM');
    expect(card).not.toContainElement(editor);
    expect(follows(card, editor)).toBe(true);
    expect(within(panel).getByRole('region', { name: 'Key' })).toBeVisible();
    const summary = screen.getByRole('region', { name: 'Summary' });
    const numbers = await screen.findByRole('region', { name: 'Key Numbers' });
    expect(follows(editor, numbers)).toBe(true);
    expect(follows(numbers, summary)).toBe(true);
    expect(card).not.toContainElement(numbers);
    expect(
      within(numbers).getByRole('heading', { name: 'Key Numbers · d (LHM) on Base' }),
    ).toBeVisible();
  }, 60_000);

  it('says beside Undo what an edit did to Effort and SFB, and to what can be typed', async () => {
    const user = userEvent.setup();
    await openEdit();
    const change = screen.getByRole('region', { name: 'Summary' });
    const effort = () =>
      within(screen.getByRole('list', { name: 'Summary metrics' }))
        .getByRole('button', { name: /^Effort/ })
        .querySelector('.lb-stat-value')?.textContent;
    const before = effort();
    key('Key LHI: f').focus();
    await user.keyboard('{Delete}');
    await waitFor(() => expect(change).toHaveTextContent(/no longer types f/), {
      timeout: 25_000,
    });
    const after = effort();
    expect(after).not.toBe(before);
    expect(change).toHaveTextContent(`Last change:Effort ${before} →to ${after}`);

    await user.click(within(change).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(change).toHaveTextContent(/now types f/));
    expect(change).toHaveTextContent(`Effort ${after} →to ${before}`);
  }, 60_000);

  it('has Undo, Redo and what an edit did in the Summary where nothing is beside the board', async () => {
    setViewportWidth(412);
    await openEdit();
    const card = screen.getByRole('region', { name: 'Board' });
    const summary = within(card).getByRole('region', { name: 'Summary' });
    expect(screen.queryByRole('region', { name: 'Last change' })).toBeNull();
    expect(within(summary).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(within(summary).queryByText('Last change:')).toBeNull();
    key('Key LHI: f').focus();
    await userEvent.keyboard('{Delete}');
    expect(
      await within(summary).findByText('Last change:', undefined, { timeout: 25_000 }),
    ).toBeInTheDocument();
  }, 60_000);

  it('keeps the board, its Legend and the word typed available on every desktop tab', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    await inspector('LHM');

    for (const tab of screen.getAllByRole('tab').map((t) => t.textContent ?? '')) {
      await user.click(screen.getByRole('tab', { name: tab }));
      const card = screen.getByRole('region', { name: 'Board' });
      expect(within(card).getByRole('button', { name: 'Legend' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'A word, typed' })).toBeInTheDocument();
      const editor = screen.getByRole('group', { name: 'Edit LHM' });
      expect(follows(card, editor)).toBe(true);
      const summary = screen.getByRole('region', { name: 'Summary' });
      expect(screen.getByRole('region', { name: 'Key Numbers' })).toBeVisible();
      expect(within(summary).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    }
  }, 120_000);

  it('draws the board in one column on the tabs that work on it, and the Summary alone on the rest', async () => {
    setViewportWidth(412);
    const user = userEvent.setup();
    await openEdit();
    for (const tab of ['Combos', 'Special Behaviors']) {
      await user.click(screen.getByRole('tab', { name: tab }));
      const card = screen.getByRole('region', { name: 'Board' });
      expect(within(card).getByRole('button', { name: 'Legend' })).toBeInTheDocument();
      expect(within(card).getByRole('region', { name: 'Summary' })).toBeInTheDocument();
      // The Key hint and the word are the Board tab's.
      expect(screen.queryByRole('region', { name: 'Key' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'A word, typed' })).toBeNull();
    }

    await user.click(screen.getByRole('tab', { name: 'Layers' }));
    expect(screen.queryByRole('region', { name: 'Board' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Legend' })).toBeNull();
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(within(summary).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    // A card of its own: not the Editor card, which holds the tabs.
    const own = summary.closest('.card');
    expect(own).not.toBeNull();
    expect(own).not.toContainElement(screen.getByRole('region', { name: 'Editor' }));
  }, 60_000);
});

describe('Compare: the Legend’s popup and the Summary under each board', () => {
  const sideOf = (side: string) =>
    screen.getByRole('group', { name: `Layers of ${side}` }).closest('section') as HTMLElement;

  it('lists the keys of the layer each side shows', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=magic-romak&b=qwerty&corpus=en-general&sample=20000', {
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    // Side A on its Symbols layer, side B on its base: each Legend follows its own board.
    await showLayer(user, 'Symbols', 'Layers of A');
    const list = await openLegend(user, 'A');
    expect(list.textContent).toContain('to reach Symbols');
    // Side B has all its keys fit their labels: its part of the popup says there is nothing to list.
    const popup = screen.getByRole('dialog', { name: 'Legend' });
    const sideB = within(popup).getByRole('region', { name: /^Legend of B:/ });
    expect(sideB.textContent).not.toContain('to reach Symbols');
    expect(within(sideB).getByText(/fits its label/)).toBeInTheDocument();
    // Each list is headed with its layout and the layer it is of.
    expect(within(popup).getByRole('heading', { name: /^A: .*Symbols$/ })).toBeInTheDocument();
  }, 60_000);

  it('opens one Legend for both sides from a button in the heat row, and starts the Summary open on both', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=20000', {
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    const [a, b] = [sideOf('A'), sideOf('B')];
    const summary = (side: HTMLElement) => within(side).getByRole('button', { name: 'Summary' });

    // One button, in the row of the Heat choice, not one under each board; nothing of the list is
    // on the page until it is opened.
    const legend = screen.getByRole('button', { name: 'Legend' });
    expect(screen.getAllByRole('button', { name: 'Legend' })).toHaveLength(1);
    expect(a).not.toContainElement(legend);
    expect(b).not.toContainElement(legend);
    // At the right of the Layouts heading, in its row, which has room: the Heat's row is as it was.
    expect(legend.closest('div.flex-wrap')).toContainElement(
      screen.getByRole('button', { name: 'Layouts' }),
    );
    expect(legend.closest('div.flex-wrap')).not.toContainElement(screen.getByLabelText('Heat'));
    expect(screen.queryByRole('list', { name: 'Key legend' })).toBeNull();
    for (const side of [a, b]) {
      expect(summary(side)).toHaveAttribute('aria-expanded', 'true');
    }

    // Both sides' lists are in the one popup: they are read against each other.
    await user.click(legend);
    const popup = await screen.findByRole('dialog', { name: 'Legend' });
    expect(within(popup).getAllByRole('region', { name: /^Legend of / })).toHaveLength(2);
    // Magic Romak's keys that do not fit their caps are listed.
    expect(
      await within(within(popup).getByRole('region', { name: /^Legend of B:/ })).findByRole(
        'list',
        { name: 'Key legend' },
      ),
    ).toBeVisible();
    await user.click(within(popup).getByRole('button', { name: 'Close' }));

    await user.click(summary(b));
    expect(summary(a)).toHaveAttribute('aria-expanded', 'false');
    expect(summary(b)).toHaveAttribute('aria-expanded', 'false');
  }, 60_000);
});
