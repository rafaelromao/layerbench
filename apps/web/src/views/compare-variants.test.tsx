import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { carried, freshStorage } from '../test/analyze-editing.js';
import { renderRoute } from '../test/render.js';
import { seedVariant } from '../test/variants.js';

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
