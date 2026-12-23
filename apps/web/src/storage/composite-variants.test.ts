import { bundledLayout, type Layout, type StorageAdapter } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { openLayout } from '../layout-session/open.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { variantsIn } from '../test/variants.js';
import { createVariant, deleteVariants, moveVariants, saveVariant } from '../variants/variants.js';
import { CompositeStorage } from './composite.js';

const qwerty = bundledLayout('qwerty') as Layout;

/** Two browsers signed in to one account, and what each does with its variants, as the app does it. */
function twoBrowsers() {
  const account = new MemoryStorage('github');
  const browser = () => {
    const local = new MemoryStorage();
    const marks = memoryMarks();
    return {
      local,
      marks,
      storage: new CompositeStorage(local, account, marks),
      /** The same browser with no connection: what it saves waits. */
      offline: new CompositeStorage(local, null, marks),
    };
  };
  return { account, laptop: browser(), phone: browser() };
}

/** A variant open in Analyze, to be saved with another description. */
async function editing(storage: StorageAdapter, id: string) {
  const opened = await openLayout(`variant:${id}`, storage);
  if (!opened.ok) throw new Error(opened.error);
  const { base = null, sha: version = null, layout } = opened;
  return (to: StorageAdapter, description: string) =>
    saveVariant(to, id, { ...layout, description }, { base, version });
}

const described = async (storage: StorageAdapter, id: string) =>
  ((await storage.get('variants', id))?.doc.layout as Layout | undefined)?.description;

/** A variant of `custom:mine` made on the laptop, which the phone has a copy of too, in step. */
async function shared() {
  const browsers = twoBrowsers();
  const { account, laptop, phone } = browsers;
  const layout = { ...qwerty, name: 'Looser', description: 'first' };
  const id = await createVariant(laptop.storage, layout, { base: 'custom:mine', beside: null });
  const stored = await account.get('variants', id);
  await phone.local.put('variants', id, stored?.doc ?? {});
  phone.marks.setBase('variants', id, stored?.meta.sha ?? '');
  return { ...browsers, id };
}

describe('A variant in two browsers of one account', () => {
  it('is made, edited and deleted in both', async () => {
    const { laptop, phone, id } = await shared();
    expect(await variantsIn(phone.storage)).toEqual([{ name: 'Looser', base: 'custom:mine' }]);

    await (await editing(laptop.storage, id))(laptop.storage, 'edited');
    expect(await described(phone.storage, id)).toBe('edited');
    await phone.storage.whenIdle();
    expect(await described(phone.local, id)).toBe('edited');

    expect(await deleteVariants(laptop.storage, [id])).toEqual([]);
    expect(await phone.storage.followDeletions()).toEqual([
      { collection: 'variants', id, name: 'Looser' },
    ]);
    expect(await phone.local.list('variants')).toEqual([]);
  });

  it('is not brought back by a browser that had only read it, saving it once it is deleted: it is asked', async () => {
    const { account, laptop, phone } = twoBrowsers();
    const id = await createVariant(
      laptop.storage,
      { ...qwerty, name: 'Looser' },
      {
        base: 'qwerty',
        beside: null,
      },
    );
    const save = await editing(phone.storage, id);
    await deleteVariants(laptop.storage, [id]);
    await phone.storage.followDeletions();

    await save(phone.storage, 'edited on the phone');
    expect(await account.get('variants', id)).toBeNull();
    expect(phone.marks.has('variants', id)).toBe(true);
    expect((await phone.storage.copyUp()).conflicts).toMatchObject([
      { collection: 'variants', id, name: 'Looser', theirs: null },
    ]);
  });

  it('is asked about where both edited it, and is the one chosen', async () => {
    const { account, laptop, phone, id } = await shared();
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    await (await editing(laptop.storage, id))(laptop.storage, 'laptop');
    const { conflicts } = await phone.storage.copyUp();
    expect(conflicts).toMatchObject([{ collection: 'variants', id, name: 'Looser' }]);
    expect(await described(account, id)).toBe('laptop');
    expect(await phone.storage.keepMine(conflicts[0])).toBe('kept');
    expect(await described(account, id)).toBe('phone');
  });

  it('is asked about where one deleted it and the other edited it', async () => {
    const { account, laptop, phone, id } = await shared();
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    await deleteVariants(laptop.storage, [id]);
    const { conflicts } = await phone.storage.copyUp();
    expect(conflicts).toMatchObject([{ collection: 'variants', id, theirs: null }]);
    expect(await account.get('variants', id)).toBeNull();
    expect(await phone.storage.keepMine(conflicts[0])).toBe('kept');
    expect(await described(account, id)).toBe('phone');
  });
});

describe('A variant whose layout changed in one browser while another edited it', () => {
  it('goes with the edit and with the layout, where the account has it moved', async () => {
    const { account, laptop, phone, id } = await shared();
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    expect(await moveVariants(laptop.storage, 'custom:mine', 'custom:ours')).toBe(true);

    expect(await phone.storage.copyUp()).toMatchObject({ copied: 1, conflicts: [], failed: [] });
    for (const store of [account, phone.local]) {
      expect(await described(store, id)).toBe('phone');
      expect(await variantsIn(store)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
    }
    expect(phone.marks.has('variants', id)).toBe(false);
  });

  it('goes with both too, where it was moved here and edited there', async () => {
    const { account, laptop, phone, id } = await shared();
    expect(await moveVariants(phone.offline, 'custom:mine', 'custom:ours')).toBe(true);
    await (await editing(laptop.storage, id))(laptop.storage, 'laptop');

    expect(await phone.storage.copyUp()).toMatchObject({ copied: 1, conflicts: [], failed: [] });
    for (const store of [account, phone.local]) {
      expect(await described(store, id)).toBe('laptop');
      expect(await variantsIn(store)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
    }
  });

  it('is not asked about by the save itself either, made on the account’s version before', async () => {
    const { account, laptop, phone, id } = await shared();
    // Read here before the move and saved after it, with nothing else waiting.
    const save = await editing(phone.storage, id);
    await moveVariants(laptop.storage, 'custom:mine', 'custom:ours');
    await save(phone.storage, 'phone');
    expect(phone.marks.has('variants', id)).toBe(false);
    expect(await described(account, id)).toBe('phone');
    expect(await variantsIn(account)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
  });

  it('is asked about where both edited it, and Keep mine keeps the layout that is there', async () => {
    const { account, laptop, phone, id } = await shared();
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    await (await editing(laptop.storage, id))(laptop.storage, 'laptop');
    await moveVariants(laptop.storage, 'custom:mine', 'custom:ours');

    const { conflicts } = await phone.storage.copyUp();
    expect(conflicts).toHaveLength(1);
    // Mine is not here any more: the layout it is of now is the account's to say.
    expect(await phone.storage.keepMine(conflicts[0])).toBe('kept');
    for (const store of [account, phone.local]) {
      expect(await described(store, id)).toBe('phone');
      expect(await variantsIn(store)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
    }
  });

  it('keeps this browser’s layout with Keep mine while that is here', async () => {
    const { account, laptop, phone, id } = await shared();
    await phone.offline.put('layouts', 'ours', { ...qwerty, id: 'ours', name: 'Ours' });
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    await moveVariants(phone.offline, 'custom:mine', 'custom:ours');
    await (await editing(laptop.storage, id))(laptop.storage, 'laptop');

    const { conflicts } = await phone.storage.copyUp();
    const own = conflicts.filter((c) => c.collection === 'variants');
    expect(own).toHaveLength(1);
    expect(await phone.storage.keepMine(own[0])).toBe('kept');
    expect(await variantsIn(account)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
  });

  it('keeps the account’s edit on the layout that is there with Keep theirs, where it was moved here', async () => {
    const { account, laptop, phone, id } = await shared();
    await account.put('layouts', 'mine', { ...qwerty, id: 'mine', name: 'Mine' });
    await (await editing(phone.storage, id))(phone.offline, 'phone');
    await (await editing(laptop.storage, id))(laptop.storage, 'laptop');
    // Renamed on the phone while its edit of the variant waits: the account's is still of Mine.
    await phone.storage.put('layouts', 'ours', { ...qwerty, id: 'ours', name: 'Ours' });
    await moveVariants(phone.storage, 'custom:mine', 'custom:ours');
    await phone.storage.delete('layouts', 'mine');

    const { conflicts } = await phone.storage.copyUp();
    expect(conflicts).toHaveLength(1);
    expect(await phone.storage.keepTheirs(conflicts[0])).toBe('kept');
    for (const store of [account, phone.local]) {
      expect(await described(store, id)).toBe('laptop');
      expect(await variantsIn(store)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
    }
    expect(phone.marks.has('variants', id)).toBe(false);
  });
});

describe('The variants the account lacks', () => {
  it('are listed with the layouts they are of', async () => {
    const { account, laptop, id } = await shared();
    // Deleted by hand on GitHub: the account keeps no record of it.
    await account.delete('variants', id);
    account.deleted = async () => [];
    expect((await laptop.storage.audit()).missing).toEqual([
      { collection: 'variants', id, name: 'Looser', base: 'custom:mine', sent: true },
    ]);
  });
});
