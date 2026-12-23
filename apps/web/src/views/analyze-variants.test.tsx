import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { bar, carried, freshStorage, key } from '../test/analyze-editing.js';
import { keyNamed } from '../test/keys.js';
import { renderRoute, toastShown } from '../test/render.js';
import { seedVariant, variantsIn } from '../test/variants.js';

/** Analyze on `ref`, in `storage`, once its first analysis is in. */
async function analyze(ref: string, storage = freshStorage()) {
  const route = renderRoute(
    `/analyze?layout=${encodeURIComponent(ref)}&corpus=en-general&sample=1000`,
    { storage },
  );
  await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
  return { ...route, storage, user: userEvent.setup() };
}

const nameField = () => within(bar()).getByLabelText('Name');
const button = (name: string) => within(bar()).getByRole('button', { name });

describe('New variant', () => {
  it('asks for a name, keeps what the editor shows beside the layout, and opens it', async () => {
    const { user, storage } = await analyze('qwerty');
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });

    await user.click(button('New variant'));
    const dialog = screen.getByRole('dialog', { name: 'New variant of Qwerty' });
    expect(within(dialog).getByLabelText('Name of the variant')).toHaveValue('Qwerty variant');
    expect(dialog).toHaveTextContent('with its unsaved changes');
    expect(await storage.list('variants')).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Create variant' }));

    await toastShown(/^Saved Qwerty variant$/);
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty variant'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.queryByText('unsaved')).toBeNull();
    expect(await variantsIn(storage)).toEqual([{ name: 'Qwerty variant', base: 'qwerty' }]);
    expect(await storage.list('layouts')).toEqual([]);

    // Qwerty itself is as it was.
    await user.selectOptions(within(bar()).getByRole('combobox', { name: 'Layout' }), 'qwerty');
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: d') })).toBeInTheDocument();
  }, 60_000);
});

describe('Save on a variant', () => {
  it.each(['qwerty', 'custom:mine'])(
    'writes over the variant of %s with nothing asked, and makes no custom layout',
    async (base) => {
      const storage = freshStorage();
      await seedVariant(storage, 'v', { base, name: 'Looser' });
      const { user, currentSearch } = await analyze('variant:v', storage);
      key('Key LHM: d').focus();
      await user.keyboard('ç{Enter}');
      await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });

      await user.click(button('Save'));
      await toastShown(/^Saved Looser$/);
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(screen.queryByText('unsaved')).toBeNull());
      expect(await storage.list('layouts')).toEqual([]);
      expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base }]);
      expect(JSON.stringify((await storage.get('variants', 'v'))?.doc)).toContain('ç');
      await waitFor(async () => expect((await carried(currentSearch()))?.id).toBe('variant:v'));
    },
    60_000,
  );

  it('has Cancel give back what was saved, which Undo takes back', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await user.click(await within(bar()).findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: d') })).toBeInTheDocument();
    expect(screen.queryByText('unsaved')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.getByText('unsaved')).toBeInTheDocument();
  }, 60_000);
});
