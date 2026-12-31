import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { layoutSnapshot, openLayout } from '../layout-session/open.js';
import {
  bar,
  carried,
  freshStorage,
  openEditWithDefaults,
  recording,
  seed,
} from '../test/analyze-editing.js';
import { shownLayer } from '../test/layers.js';
import { renderRoute } from '../test/render.js';

async function openImport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Layers' }));
  await user.click(screen.getByRole('button', { name: 'Import layers…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Import layers' }));
  return {
    dialog,
    picker: dialog.getByRole('combobox', { name: 'Source layout' }),
    submit: dialog.getByRole('button', { name: 'Import' }),
  };
}
describe('Import layers in Analyze', () => {
  it('previews the names, accepts a clean cycle without confirmation and lands on the first copy', async () => {
    const user = userEvent.setup();
    await openEditWithDefaults();
    const { dialog, picker, submit } = await openImport(user);
    expect(submit).toBeDisabled();
    await user.selectOptions(picker, 'magic-romak');
    await user.click(await dialog.findByRole('checkbox', { name: 'Symbols' }));
    await user.click(dialog.getByRole('checkbox', { name: 'Numbers' }));
    expect(dialog.getByRole('status')).toHaveTextContent(/Numbers 2, Symbols 2.*base.*layer key/i);
    expect(submit).toBeEnabled();
    await user.click(submit);
    expect(screen.queryByRole('dialog', { name: 'Import layers' })).toBeNull();
    expect(screen.getByLabelText('Name of layer Numbers 2')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Board' }));
    await waitFor(() => expect(shownLayer()).toBe('Numbers 2'));
  }, 60000);

  it('keeps the earlier edit through undo and redo, refreshes analysis and saves a stand-alone copy', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seed(storage, 'magic-romak', 'other', { name: 'Other' });
    const { client, requests } = recording();
    const { currentSearch } = renderRoute('/analyze?layout=custom%3Amine&sample=1000', {
      storage,
      client,
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25000 });
    await user.click(screen.getByRole('tab', { name: 'Layers' }));
    await user.type(screen.getByLabelText('New layer name'), 'Nav');
    await user.click(screen.getByRole('button', { name: 'Add layer' }));
    await waitFor(async () =>
      expect((await carried(currentSearch()))?.layers.at(-1)?.name).toBe('Nav'),
    );
    const before = currentSearch();
    const { dialog, picker, submit } = await openImport(user);
    await user.selectOptions(picker, 'custom:other');
    await user.click(await dialog.findByRole('checkbox', { name: 'Numbers' }));
    await user.click(dialog.getByRole('checkbox', { name: 'Symbols' }));
    expect(currentSearch()).toBe(before);
    await user.click(submit);
    await waitFor(() =>
      expect(
        requests.some((r) => Array.isArray(r.layout.layers) && r.layout.layers.length === 4),
      ).toBe(true),
    );
    expect((await storage.get('layouts', 'mine'))?.doc.layers).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByLabelText('Name of layer Numbers')).toBeNull();
    expect(screen.queryByLabelText('Name of layer Symbols')).toBeNull();
    expect(screen.getByLabelText('Name of layer Nav')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    await waitFor(async () => expect((await carried(currentSearch()))?.layers).toHaveLength(4));
    await user.click(within(bar()).getByRole('button', { name: 'Save' }));
    await waitFor(async () =>
      expect((await storage.get('layouts', 'mine'))?.doc.layers).toHaveLength(4),
    );
    await storage.delete('layouts', 'other');
    const reopened = await openLayout('custom:mine', storage);
    if (!reopened.ok) throw Error(reopened.error);
    const snapshot = await layoutSnapshot(reopened.layout);
    const shared = await openLayout(snapshot.ref, freshStorage());
    expect(shared.ok && shared.layout.layers.map((l) => l.name)).toEqual([
      'Base',
      'Nav',
      'Numbers',
      'Symbols',
    ]);
    expect(shared.ok && shared.layout.combos).toEqual(reopened.layout.combos);
  }, 120_000);
});
