import { bundledLayout, type Layout, NameTakenError } from '@layerbench/core';
import { describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../test/memory-storage.js';
import { seedVariant } from '../test/variants.js';
import {
  freeCopyName,
  idToStoreAt,
  retryingSaver,
  sameDocument,
  saveNewLayout,
} from './save-new.js';

const qwerty = bundledLayout('qwerty') as Layout;

describe('saveNewLayout', () => {
  it('stores the layout under the id its name gives, with that id in the document', async () => {
    const storage = new MemoryStorage();
    const { id } = await saveNewLayout(storage, { ...qwerty, name: 'My Board' }, 'Create');
    expect(id).toBe('my-board');
    const stored = await storage.get('layouts', id);
    expect(stored?.doc.id).toBe('my-board');
    expect(stored?.doc.name).toBe('My Board');
  });

  it('numbers the id rather than overwrite a layout whose different name slugs the same', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'My Board' }, 'First');
    const second = await saveNewLayout(storage, { ...qwerty, name: 'My-Board' }, 'Second');
    expect(second.id).toBe('my-board-2');
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual([
      'my-board',
      'my-board-2',
    ]);
  });

  it('makes no second layout under a name one has: it says which, and writes nothing', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'Magic Breeze' }, 'First');
    const heard = vi.fn();
    const refused = saveNewLayout(storage, { ...qwerty, name: ' magic  breeze' }, 'Again', heard);
    await expect(refused).rejects.toBeInstanceOf(NameTakenError);
    await expect(refused).rejects.toMatchObject({
      taken: { id: 'magic-breeze', name: 'Magic Breeze' },
    });
    expect(heard).not.toHaveBeenCalled();
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['magic-breeze']);
  });

  it('overwrites the layout that has the name when asked to, under its id', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'Magic Breeze' }, 'First');
    const saved = await saveNewLayout(
      storage,
      { ...qwerty, name: 'Magic Breeze', description: 'newer' },
      'Overwrite',
      undefined,
      { overwrite: 'magic-breeze' },
    );
    expect(saved).toMatchObject({ id: 'magic-breeze' });
    expect(await storage.list('layouts')).toHaveLength(1);
    expect((await storage.get('layouts', 'magic-breeze'))?.doc).toMatchObject({
      id: 'magic-breeze',
      description: 'newer',
    });
  });

  it('does not overwrite a layout renamed since it was offered: it asks about the name anew', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'Gust' }, 'First');
    await storage.put('layouts', 'gust', {
      ...(await storage.get('layouts', 'gust'))?.doc,
      name: 'Gale',
    });
    expect(
      await saveNewLayout(storage, { ...qwerty, name: 'Gust' }, 'Overwrite', undefined, {
        overwrite: 'gust',
      }),
    ).toMatchObject({ id: 'gust-2' });
    expect((await storage.get('layouts', 'gust'))?.doc.name).toBe('Gale');
  });

  it('saves under another name picked instead, beside the one that had it', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'Magic Breeze' }, 'First');
    expect(
      await saveNewLayout(storage, { ...qwerty, name: 'Magic Breeze 2' }, 'Second'),
    ).toMatchObject({ id: 'magic-breeze-2' });
    expect((await storage.list('layouts')).map((e) => e.name)).toEqual([
      'Magic Breeze',
      'Magic Breeze 2',
    ]);
  });

  it('says which id it took before it writes, so a save that fails can be found again', async () => {
    const storage = new MemoryStorage();
    await saveNewLayout(storage, { ...qwerty, name: 'Mine' }, 'First');
    const heard: [string, unknown][] = [];
    storage.put = async () => {
      expect(heard.map(([id]) => id)).toEqual(['mine-2']);
      throw new Error('offline');
    };
    await expect(
      saveNewLayout(storage, { ...qwerty, name: 'Mine!' }, 'Second', (id, doc) =>
        heard.push([id, doc]),
      ),
    ).rejects.toThrow('offline');
    expect(heard).toHaveLength(1);
    expect(heard[0][1]).toMatchObject({ id: 'mine-2', name: 'Mine!' });
  });

  it('takes no id a variant is left the variant of, so a new layout has none of another’s', async () => {
    const storage = new MemoryStorage();
    await seedVariant(storage, 'v', { base: 'custom:gust', name: 'Left behind' });
    await seedVariant(storage, 'w', { base: 'breeze', name: 'Of one that comes with the app' });
    expect((await saveNewLayout(storage, { ...qwerty, name: 'Gust' }, 'Create')).id).toBe('gust-2');
    // A layout that comes with the app is no custom one: its id is free here.
    expect((await saveNewLayout(storage, { ...qwerty, name: 'Breeze' }, 'Create')).id).toBe(
      'breeze',
    );
  });

  it('stores the layout all the same where the variants cannot be listed', async () => {
    const storage = new MemoryStorage();
    const list = storage.list.bind(storage);
    vi.spyOn(storage, 'list').mockImplementation(async (collection) => {
      if (collection === 'variants') throw new Error('unreadable');
      return list(collection);
    });
    expect((await saveNewLayout(storage, { ...qwerty, name: 'Gust' }, 'Create')).id).toBe('gust');
  });

  it('passes the commit message on', async () => {
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    const messages: (string | undefined)[] = [];
    storage.put = async (collection, id, doc, opts) => {
      messages.push(opts?.message);
      return put(collection, id, doc, opts);
    };
    await saveNewLayout(storage, qwerty, 'Import layout Qwerty');
    expect(messages).toEqual(['Import layout Qwerty']);
  });
});

describe('idToStoreAt', () => {
  const entries = [
    { id: 'gust', name: 'Gust' },
    { id: 'mine', name: 'Mine' },
  ];

  it('is a free id from the name for a layout not stored yet', () => {
    expect(idToStoreAt(entries, 'Gale', null, undefined)).toBe('gale');
    expect(idToStoreAt(entries, 'Gust!', null, undefined)).toBe('gust-2');
  });

  it('is the id a stored layout has while its name still gives it, and a new one once renamed', () => {
    expect(idToStoreAt(entries, 'Mine', 'mine', undefined)).toBe('mine');
    expect(idToStoreAt(entries, 'Ours', 'mine', undefined)).toBe('ours');
    expect(idToStoreAt(entries, 'Gust!', 'mine', undefined)).toBe('gust-2');
  });

  it('refuses the name of another, new or stored', () => {
    expect(() => idToStoreAt(entries, ' gust', null, undefined)).toThrow(NameTakenError);
    expect(() => idToStoreAt(entries, 'Gust', 'mine', undefined)).toThrow(NameTakenError);
  });

  it('is the id chosen to overwrite, unless that layout has another name by now', () => {
    expect(idToStoreAt(entries, 'Gust', 'mine', 'gust')).toBe('gust');
    expect(idToStoreAt(entries, 'Gust', null, 'gust')).toBe('gust');
    expect(idToStoreAt(entries, 'Gale', 'mine', 'gust')).toBe('gale');
    // One the list does not have is still where it goes: there is no name to have changed.
    expect(idToStoreAt(entries, 'Gale', null, 'gone')).toBe('gone');
  });
});

describe('freeCopyName', () => {
  it('is the name with copy after it', () => {
    expect(freeCopyName('Qwerty', ['Qwerty', 'Dvorak'])).toBe('Qwerty copy');
  });

  it('is numbered while a layout already has the name', () => {
    expect(freeCopyName('Qwerty', ['Qwerty copy'])).toBe('Qwerty copy 2');
    expect(freeCopyName('Qwerty', ['Qwerty copy', 'Qwerty copy 2'])).toBe('Qwerty copy 3');
  });

  it('compares names as they read, not as they are written', () => {
    expect(freeCopyName('  Qwerty ', ['qwerty COPY '])).toBe('Qwerty copy 2');
    expect(freeCopyName('Qwerty', ['Qwerty  copy'])).toBe('Qwerty copy 2');
  });
});

describe('sameDocument', () => {
  it('reads documents alike whichever order their keys came in', () => {
    expect(
      sameDocument(
        { a: 1, b: { c: 2, d: [1, { e: 1, f: 2 }] } },
        { b: { d: [1, { f: 2, e: 1 }], c: 2 }, a: 1 },
      ),
    ).toBe(true);
  });

  it('tells documents that differ, in a value or in the order of a list', () => {
    expect(sameDocument({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameDocument({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameDocument({ a: 1 }, { a: 1, b: 1 })).toBe(false);
  });
});

describe('retryingSaver', () => {
  /** Storage whose writes land and then fail, as a repository that is down does after the browser. */
  function writesThenFails(storage: MemoryStorage) {
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    return () => {
      storage.put = put;
    };
  }

  it('gives the version it wrote, which the editor then saves over', async () => {
    const storage = new MemoryStorage();
    const saved = await saveNewLayout(storage, { ...qwerty, name: 'Fresh' }, 'First');
    expect(saved.sha).toBe((await storage.get('layouts', saved.id))?.meta.sha);
  });

  it('saves as saveNewLayout does when nothing failed before', async () => {
    const storage = new MemoryStorage();
    const save = retryingSaver();
    expect(await save(storage, { ...qwerty, name: 'Mine' }, 'One')).toMatchObject({ id: 'mine' });
    await expect(save(storage, { ...qwerty, name: 'Mine' }, 'Two')).rejects.toBeInstanceOf(
      NameTakenError,
    );
    expect(
      await save(storage, { ...qwerty, name: 'Mine', description: 'newer' }, 'Three', {
        overwrite: 'mine',
      }),
    ).toMatchObject({ id: 'mine' });
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['mine']);
    expect((await storage.get('layouts', 'mine'))?.doc.description).toBe('newer');
  });

  it('takes over what a failed save wrote when the same layout is saved again', async () => {
    const storage = new MemoryStorage();
    const save = retryingSaver();
    const mend = writesThenFails(storage);
    await expect(save(storage, { ...qwerty, name: 'Mine' }, 'One')).rejects.toThrow('offline');
    mend();
    expect(await save(storage, { ...qwerty, name: 'Mine' }, 'Two')).toMatchObject({ id: 'mine' });
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['mine']);
  });

  it('makes a layout of its own of a different one saved after a failure', async () => {
    const storage = new MemoryStorage();
    const save = retryingSaver();
    const mend = writesThenFails(storage);
    await expect(save(storage, { ...qwerty, name: 'Mine' }, 'One')).rejects.toThrow('offline');
    mend();
    expect(await save(storage, { ...qwerty, name: 'Yours' }, 'Two')).toMatchObject({ id: 'yours' });
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual(['mine', 'yours']);
  });

  it('leaves alone a different layout that has the id the failed save took', async () => {
    const storage = new MemoryStorage();
    const save = retryingSaver();
    const put = storage.put.bind(storage);
    storage.put = async () => {
      throw new Error('offline');
    };
    await expect(save(storage, { ...qwerty, name: 'Mine' }, 'One')).rejects.toThrow('offline');
    storage.put = put;
    await saveNewLayout(storage, { ...qwerty, name: 'Theirs', description: 'not mine' }, 'Theirs');
    // Theirs took "theirs"; put another there under the failed id to be sure it is not overwritten.
    await put('layouts', 'mine', {
      ...(await storage.get('layouts', 'theirs'))?.doc,
      id: 'mine',
      name: 'Theirs too',
    });
    expect(await save(storage, { ...qwerty, name: 'Mine' }, 'Two')).toMatchObject({ id: 'mine-2' });
    expect((await storage.get('layouts', 'mine'))?.doc.description).toBe('not mine');
  });
});
