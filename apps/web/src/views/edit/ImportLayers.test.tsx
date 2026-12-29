import { bundledLayout, compileLayout, type Layout } from '@layerbench/core';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { setCommunitySource } from '../../community/community.js';
import { StorageProvider } from '../../storage/use-storage.js';
import { freshStorage, seed } from '../../test/analyze-editing.js';
import { branchWith, communityDoc } from '../../test/community.js';
import { seedVariant } from '../../test/variants.js';
import { LayersPanel } from './LayersPanel.js';
import { initialState } from './reducer.js';

async function open(storage = freshStorage()) {
  const layout = bundledLayout('qwerty') as Layout;
  const state = initialState(layout, compileLayout(layout));
  const send = vi.fn();
  const user = userEvent.setup();
  render(
    <StorageProvider adapter={storage}>
      <LayersPanel state={state} send={send} />
    </StorageProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Import layers…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Import layers' }));
  const picker = dialog.getByRole('combobox', { name: 'Source layout' });
  const submit = dialog.getByRole('button', { name: 'Import' });
  return { dialog, picker, submit, user, send };
}

describe('Import layers', () => {
  it('asks for acceptance of the exact losses, resetting it with the selection', async () => {
    const { dialog, picker, submit, user, send } = await open();
    await user.selectOptions(picker, 'magic-romak');
    await user.click(await dialog.findByRole('checkbox', { name: 'Numbers' }));
    expect(submit).toBeDisabled();
    const accept = () => dialog.getByRole('checkbox', { name: 'I accept these changes' });
    expect(accept()).toHaveAccessibleDescription(/Numbers R0.*hold for Symbols/);
    await user.click(accept());
    expect(submit).toBeEnabled();
    await user.click(dialog.getByRole('checkbox', { name: 'Alpha 2' }));
    expect(accept()).not.toBeChecked();
    expect(accept()).toHaveAccessibleDescription(/ç.*Ç extension/);
    expect(submit).toBeDisabled();
    await user.click(accept());
    await user.click(submit);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('forgets previous choices, ignores late reads, and leaves the draft alone after a failed read or Cancel', async () => {
    const storage = freshStorage();
    await seed(storage, 'magic-romak', 'slow', { name: 'Slow' });
    await seed(storage, 'qwerty', 'broken', { name: 'Broken' });
    await seedVariant(storage, 'v', {
      base: 'qwerty',
      name: 'Variant',
      layers: [
        { id: 'variant-base', name: 'Alphabet', bindings: { L0: { kind: 'kp', symbol: ' ' } } },
      ],
    });
    setCommunitySource(branchWith(communityDoc('local', 'Community board')));
    const { dialog, picker, submit, user, send } = await open(storage);
    const read = storage.get.bind(storage);
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = read('layouts', 'slow');
    vi.spyOn(storage, 'get').mockImplementation(async (kind, id) => {
      if (id === 'slow') {
        await pending;
        return slow;
      }
      if (id === 'broken') throw Error('Offline');
      return read(kind, id);
    });
    await user.selectOptions(picker, 'community:local');
    await user.click(await dialog.findByRole('checkbox', { name: /Base/ }));
    expect(submit).toBeEnabled();
    await user.selectOptions(picker, 'custom:slow');
    expect(submit).toBeDisabled();
    expect(dialog.queryByRole('checkbox')).toBeNull();
    await user.selectOptions(picker, 'variant:v');
    const choice = await dialog.findByRole('checkbox', { name: /Alphabet/ });
    await act(async () => {
      release();
      await slow;
    });
    expect(choice).toBeInTheDocument();
    expect(choice).not.toBeChecked();
    await user.click(choice);
    await user.selectOptions(picker, 'custom:broken');
    expect(await dialog.findByRole('alert')).toHaveTextContent(/Offline/);
    expect(submit).toBeDisabled();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(send).not.toHaveBeenCalled();
  });
});
