import { bundledLayout, type Layout } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { freshStorage, key, openEdit, seed } from '../test/analyze-editing.js';
import { withoutLetter } from '../test/qwerty.js';
import { renderRoute } from '../test/render.js';
import { setPointerKind, setViewportWidth } from '../test/setup.js';

const bands = (within: ParentNode = document) => within.querySelectorAll('.lb-band').length;
const note = () => screen.queryByRole('note', { name: 'Not rated' });

/** Qwerty with no key for `f`, stored as `custom:lacking`. */
async function lacking() {
  const storage = freshStorage();
  const { layers } = withoutLetter(bundledLayout('qwerty') as Layout, 'f');
  await seed(storage, 'qwerty', 'lacking', { name: 'Lacking', layers });
  return storage;
}

describe('a layout that cannot type a letter of the text', () => {
  it('is not rated in Analyze from the edit that lost it, and is again once it has it back', async () => {
    const user = userEvent.setup();
    await openEdit();
    expect(bands()).toBeGreaterThan(20);
    expect(note()).toBeNull();

    key('Key LHI: f').focus();
    await user.keyboard('{Delete}');
    expect(note()).toHaveTextContent(
      'Not rated. This layout cannot type f, and words left out make the numbers look better than they are.',
    );
    expect(bands()).toBe(0);
    // The numbers are still there, every one, over the note's place in the Summary.
    const summary = screen.getByRole('list', { name: 'Summary metrics' });
    expect(within(summary).getByRole('button', { name: /^Effort/ })).toBeInTheDocument();
    expect(note()!.compareDocumentPosition(summary)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(note()).toBeNull(), { timeout: 25_000 });
    expect(bands()).toBeGreaterThan(20);
  }, 90_000);

  it('keeps its ratings without a character that is not one, which is only told', async () => {
    const user = userEvent.setup();
    await openEdit();
    const rated = bands();
    key('Key RBM: ,').focus();
    await user.keyboard('{Delete}');
    expect(await screen.findByRole('list', { name: 'Missing keys' })).toBeInTheDocument();
    expect(note()).toBeNull();
    expect(bands()).toBe(rated);
  }, 90_000);

  it('is rated with no Shift key on a text with capitals, which it types as letters', async () => {
    renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=1000&case=model', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    expect(await screen.findByRole('list', { name: 'Missing keys' })).toHaveTextContent('T');
    expect(note()).toBeNull();
    expect(bands()).toBeGreaterThan(20);
  }, 90_000);

  it('is rated without the accented letters of the text’s language, which are told', async () => {
    renderRoute('/analyze?layout=qwerty&corpus=pt-br-general&sample=1000', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    expect(await screen.findByRole('note', { name: 'Language coverage' })).toHaveTextContent(
      /cannot type \d+ characters Português needs: á à ã/,
    );
    expect(note()).toBeNull();
    expect(bands()).toBeGreaterThan(20);
  }, 90_000);

  it('is told the accented letters beside the one it is not rated for', async () => {
    renderRoute('/analyze?layout=custom:lacking&corpus=pt-br-general&sample=1000', {
      storage: await lacking(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(note()).toHaveTextContent(/cannot type f,/));
    expect(screen.getByRole('note', { name: 'Language coverage' })).toHaveTextContent(
      /characters Português needs: á à ã/,
    );
  }, 90_000);

  it('is told them in Compare, on the side that lacks them, and rated', async () => {
    renderRoute('/compare?layout=qwerty&b=romak&corpus=pt-br-general&sample=1000', {
      storage: freshStorage(),
    });
    const told = await screen.findByRole(
      'note',
      { name: 'Language coverage' },
      { timeout: 25_000 },
    );
    expect(told).toHaveTextContent(/characters Português needs: á à ã/);
    const board = screen.getByRole('group', { name: 'Layers of A' });
    expect(board.closest('section')).toContainElement(told);
    expect(note()).toBeNull();
  }, 90_000);

  it('has no rating in the popup of a number either, on a phone', async () => {
    setPointerKind('touch');
    setViewportWidth(390);
    const user = userEvent.setup();
    renderRoute('/analyze?layout=custom:lacking&corpus=en-general&sample=1000', {
      storage: await lacking(),
    });
    const summary = await screen.findByRole(
      'list',
      { name: 'Summary metrics' },
      { timeout: 25_000 },
    );
    await waitFor(() => expect(note()).toHaveTextContent(/cannot type f,/));
    await user.click(within(summary).getByRole('button', { name: /^SFB/ }));
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', { name: /^SFB/ }),
    ).toBeInTheDocument();
    expect(bands()).toBe(0);
  }, 90_000);

  it('is not rated in Compare, where the other side is', async () => {
    renderRoute('/compare?layout=custom:lacking&b=romak&corpus=en-general&sample=1000', {
      storage: await lacking(),
    });
    const cardOf = async (side: string) =>
      (await screen.findByRole('group', { name: `Layers of ${side}` })).closest(
        'section',
      ) as HTMLElement;
    const [a, b] = [await cardOf('A'), await cardOf('B')];
    await waitFor(() => expect(bands(b)).toBeGreaterThan(5), { timeout: 25_000 });
    await within(a).findByRole('note', { name: 'Not rated' }, { timeout: 25_000 });
    expect(bands(a)).toBe(0);
    expect(within(b).queryByRole('note', { name: 'Not rated' })).toBeNull();
    // So in the table: a number of each, and a badge on one.
    const [row] = await screen.findAllByRole('row', { name: /^Same finger bigrams/ });
    const [, first, second] = row.querySelectorAll('td');
    expect([bands(first), bands(second)]).toEqual([0, 1]);
    // And no side is named the better, in any row.
    for (const r of within(screen.getByRole('table')).getAllByRole('row').slice(1))
      expect(r.lastElementChild).toHaveTextContent(/^–$/);
  }, 90_000);
});
