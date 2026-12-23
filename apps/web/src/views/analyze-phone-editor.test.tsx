import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  inspector,
  key,
  openComboEdit,
  openEdit,
} from '../test/analyze-editing.js';
import { setPointerKind, setViewportWidth } from '../test/setup.js';

const follows = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The Board card's own parts, top to bottom: the board, then what is under it. */
const card = () => screen.getByRole('region', { name: 'Board' });
const summary = () => within(card()).getByRole('region', { name: 'Summary' });
const boardArea = () => document.querySelector('.lb-board-area') as Element;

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
});

describe('Analyze at a desk, with a key selected', () => {
  it("keeps the editor beside the board's card and the key's numbers in it", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(key('Key LHM: d'));
    const editor = await inspector('LHM');
    expect(card()).not.toContainElement(editor);
    const numbers = await screen.findByRole('region', { name: 'Key numbers' });
    expect(follows(boardArea(), numbers)).toBe(true);
    expect(follows(numbers, summary())).toBe(true);
    expect(screen.queryByRole('button', { name: 'Key metrics' })).toBeNull();
  }, 60_000);
});
