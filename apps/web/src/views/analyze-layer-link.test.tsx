import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../state/toasts.js';
import { freshStorage, seed } from '../test/analyze-editing.js';
import { shownLayer } from '../test/layers.js';
import { renderRoute } from '../test/render.js';
import { addressTooLong } from '../url/address-budget.js';
import { MAX_INLINE_BYTES } from '../url/inline.js';
import { parseParams, type RawSearch, toSearch } from '../url/params.js';

/**
 * Analyze's selected layer and the layer the address names, as Workbench keeps them paired
 * (`LayerLink`): its two effects run in order, the one that follows the layout before the one that
 * follows the address.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

const tooLong = (search: RawSearch) => addressTooLong('analyze', search, window.location.origin);

/**
 * A saved layout's id long enough that its address has room for the layout on its first layer but
 * not for a layer after it, while a draft kept in this tab, whose reference is short, has room for
 * that layer. (Too large to travel whole, the layout stays in the address by that id.)
 */
function crowdingId(): string {
  const search = (id: string, layer: number) =>
    toSearch(parseParams({ layout: `custom:${id}`, corpus: 'en-general', sample: '20000' }), {
      layer,
    });
  let id = 'crowded';
  while (!tooLong(search(id, 1))) id += 'x';
  expect(tooLong(search(id, 0))).toBe(false);
  expect(tooLong(search(id, 1))).toBe(true);
  expect(
    tooLong({ ...search(id, 1), layout: `local-draft:${crypto.randomUUID()}` } as RawSearch),
  ).toBe(false);
  return id;
}

describe('Analyze: the selected layer and the link', () => {
  it('pairs a layer added with its draft, so the address is never asked for it on the layout before', async () => {
    const id = crowdingId();
    const storage = freshStorage();
    await seed(storage, 'qwerty', id, {
      name: 'Crowded',
      description: 'x'.repeat(MAX_INLINE_BYTES),
    });
    const { currentSearch } = renderRoute(
      `/analyze?${new URLSearchParams({ layout: `custom:${id}`, corpus: 'en-general', sample: '20000' })}`,
      { storage },
    );
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    expect(new URLSearchParams(currentSearch()).get('layout')).toBe(`custom:${id}`);
    const errors = vi.spyOn(toast, 'error');

    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Layers' }));
    await user.type(screen.getByLabelText('New layer name'), 'Nav');
    await user.click(screen.getByRole('button', { name: 'Add layer' }));
    await user.click(screen.getByRole('tab', { name: 'Board' }));

    // The draft, kept in this tab, takes the layer with it; the saved layout's address, which has
    // no room for it, is never written with it, so nothing is refused and the board stays on it.
    await waitFor(() =>
      expect(new URLSearchParams(currentSearch()).get('layout')).toMatch(/^(local-draft|inline):/),
    );
    expect(new URLSearchParams(currentSearch()).get('layer')).toBe('1');
    expect(shownLayer()).toBe('Nav');
    expect(errors).not.toHaveBeenCalled();
  }, 60_000);
});
