import type { Layout, StorageAdapter } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { CompositeStorage } from '../storage/composite.js';
import { fakeSync, syncingStorage } from '../test/fake-sync.js';
import {
  carried,
  mapStore,
  opened,
  seed,
  session,
  settled,
  withCedilla,
} from '../test/layout-session.js';
import { MemoryLink } from '../test/memory-link.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { seedVariant, variantsIn } from '../test/variants.js';
import { variantId } from '../variants/ref.js';
import { moveVariants } from '../variants/variants.js';
import { webDrafts } from './drafts.js';
import { isLocalDraft } from './local-draft.js';
import { createLayoutSession } from './session.js';

describe('A new variant', () => {
  it('is what it is given, beside the layout in hand, stored and opened with nothing unsaved', async () => {
    const storage = new MemoryStorage();
    const { s, link } = session('qwerty', { storage });
    const state = await opened(s);
    const edited = withCedilla(state.layout);
    s.edited(edited, true);

    expect(await s.newVariant({ ...edited, name: 'Mine' })).toMatchObject({ ok: true });

    expect(await variantsIn(storage)).toEqual([{ name: 'Mine', base: 'qwerty' }]);
    expect(await storage.list('layouts')).toEqual([]);
    const now = await opened(s);
    expect(now).toMatchObject({ layout: { name: 'Mine' }, base: 'qwerty', startsUnsaved: false });
    expect(now.layout.layers[0].bindings.LHM).toEqual({ kind: 'kp', symbol: 'ç' });
    // The link carries it whole, by an id no document can have, so it is never a custom layout's.
    const id = (await storage.list('variants'))[0].id;
    const sent = (await carried(link.current())) as Layout;
    expect(variantId(sent.id as string)).toBe(id);
    expect(now.pickedRef).toBe(`variant:${id}`);
    // Qwerty is as it was.
    link.visit('qwerty');
    expect((await opened(s)).layout.layers[0].bindings.LHM).not.toEqual({
      kind: 'kp',
      symbol: 'ç',
    });
  });
});

describe('Edits made after a new variant is asked for, before it is open', () => {
  /** `layout` with `ñ` on its left index finger's home key. */
  const withEnye = (layout: Layout): Layout => ({
    ...layout,
    layers: layout.layers.map((l, i) =>
      i === 0 ? { ...l, bindings: { ...l.bindings, LHI: { kind: 'kp', symbol: 'ñ' } } } : l,
    ),
  });
  /** Runs `then` once, when `storage` is next asked to `method` a document of `collection`. */
  function once(
    storage: MemoryStorage,
    method: 'get' | 'put',
    collection: string,
    then: () => void,
  ) {
    const asked = storage[method].bind(storage) as (...args: unknown[]) => Promise<unknown>;
    let done = false;
    Object.assign(storage, {
      [method]: async (...args: unknown[]) => {
        const answer = await asked(...args);
        if (!done && args[0] === collection) {
          done = true;
          then();
        }
        return answer;
      },
    });
  }

  it.each([
    ['stored', 'put'],
    ['read back', 'get'],
  ] as const)('go with it, unsaved, when made while it is %s', async (_when, method) => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link } = session('custom:mine', { storage });
    const edited = withCedilla((await opened(s)).layout);
    s.edited(edited, true);
    once(storage, method, 'variants', () => s.edited(withEnye(edited), true));

    expect(await s.newVariant({ ...edited, name: 'Tighter' })).toMatchObject({ ok: true });

    const id = (await storage.list('variants'))[0].id;
    const now = await opened(s);
    expect(now).toMatchObject({
      layout: { name: 'Tighter', id: `variant:${id}` },
      storedId: `variant:${id}`,
      base: 'custom:mine',
      startsUnsaved: true,
    });
    expect(now.layout.layers[0].bindings).toMatchObject({
      LHM: { kind: 'kp', symbol: 'ç' },
      LHI: { kind: 'kp', symbol: 'ñ' },
    });
    // Its link has them too, so it can be sent, and opened again as the variant with them unsaved.
    expect(await carried(link.current())).toMatchObject({ name: 'Tighter', id: `variant:${id}` });
    expect(await s.link()).toBe(link.current());
    link.visit(link.current());

    // Saved, they are the variant's; the layout it was made from never had any of it.
    s.edited(now.layout, true);
    expect(await s.save(now.layout)).toMatchObject({ ok: true, id: `variant:${id}` });
    const kept = JSON.stringify((await storage.get('variants', id))?.doc);
    expect(kept).toContain('ç');
    expect(kept).toContain('ñ');
    const mine = JSON.stringify((await storage.get('layouts', 'mine'))?.doc);
    expect(mine).not.toContain('ç');
    expect(mine).not.toContain('ñ');
  });

  it('go with a copy too, under its name unless they gave another', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const { layout } = await opened(s);
    s.edited(layout, false);
    once(storage, 'put', 'layouts', () => s.edited({ ...layout, name: 'Renamed' }, true));

    expect(await s.duplicate({ ...layout, name: 'Copy' })).toMatchObject({ ok: true, id: 'copy' });

    expect(await opened(s)).toMatchObject({
      layout: { name: 'Renamed', id: 'copy' },
      storedId: 'copy',
      startsUnsaved: true,
    });
    expect((await storage.get('layouts', 'copy'))?.doc).toMatchObject({ name: 'Copy' });
  });

  it('are none where they were taken back: it opens as it was stored', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const { layout } = await opened(s);
    const edited = withCedilla(layout);
    s.edited(edited, true);
    // Cancel, or Undo back to the layout as it was opened.
    once(storage, 'put', 'variants', () => s.edited(layout, false));
    expect(await s.newVariant({ ...edited, name: 'Mine' })).toMatchObject({ ok: true });
    const now = await opened(s);
    expect(now).toMatchObject({ layout: { name: 'Mine' }, startsUnsaved: false });
    expect(now.layout.layers[0].bindings.LHM).toEqual({ kind: 'kp', symbol: 'ç' });
  });

  it('are kept in this tab where the address cannot take them, and still sent whole', async () => {
    const storage = new MemoryStorage();
    const link = new MemoryLink('qwerty', 0, {
      tooLong: (search) => String(search.layout).startsWith('inline:'),
    });
    const s = createLayoutSession(
      { storage: () => storage, drafts: webDrafts(mapStore()), link },
      { linkDelayMs: 5 },
    );
    const edited = withCedilla((await opened(s)).layout);
    s.edited(edited, true);
    once(storage, 'put', 'variants', () => s.edited(withEnye(edited), true));
    expect(await s.newVariant({ ...edited, name: 'Mine' })).toMatchObject({ ok: true });

    const now = await opened(s);
    const ref = `variant:${(await storage.list('variants'))[0].id}`;
    expect(now).toMatchObject({ storedId: ref, startsUnsaved: true });
    s.edited(now.layout, true);
    // Not the variant's own reference, which would open it without them.
    expect(isLocalDraft(link.current())).toBe(true);
    const sent = (await carried((await s.link()) as string)) as Layout;
    expect(sent.id).toBe(ref);
    expect(sent.layers[0].bindings.LHI).toEqual({ kind: 'kp', symbol: 'ñ' });
    // Back to it, as from Compare, they are still there.
    const here = link.current();
    link.visit('colemak');
    await opened(s);
    link.visit(here);
    expect(await opened(s)).toMatchObject({
      layout: { name: 'Mine' },
      storedId: ref,
      base: 'qwerty',
      startsUnsaved: true,
    });
  });

  it('are none where the editor only says again what was stored', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const edited = withCedilla((await opened(s)).layout);
    s.edited(edited, true);
    once(storage, 'put', 'variants', () => s.edited({ ...edited }, true));
    expect(await s.newVariant({ ...edited, name: 'Mine' })).toMatchObject({ ok: true });
    expect(await opened(s)).toMatchObject({ layout: { name: 'Mine' }, startsUnsaved: false });
  });

  it('leave a layout opened meanwhile alone', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const edited = withCedilla((await opened(s)).layout);
    s.edited(edited, true);
    let other: Promise<void> | undefined;
    once(storage, 'put', 'variants', () => {
      other = s.open('colemak');
    });
    expect(await s.newVariant({ ...edited, name: 'Mine' })).toMatchObject({ ok: true });
    await other;
    expect(await opened(s)).toMatchObject({ layout: { name: 'Colemak' }, startsUnsaved: false });
    expect(await variantsIn(storage)).toEqual([{ name: 'Mine', base: 'qwerty' }]);
  });
});

describe("A variant's link", () => {
  /** A custom layout and a variant stored under one id, which only their links tell apart. */
  async function twins() {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'twin', { name: 'The custom one' });
    await seedVariant(storage, 'twin', { base: 'qwerty', name: 'The variant' });
    return storage;
  }

  it('opens the variant where it is stored, never the custom layout with its id', async () => {
    const storage = await twins();
    const first = session('variant:twin', { storage });
    expect(await opened(first.s)).toMatchObject({
      layout: { name: 'The variant' },
      storedId: 'variant:twin',
      base: 'qwerty',
      startsUnsaved: false,
    });

    // The link it is given carries it whole: another tab opens the variant from that too.
    const sent = first.link.current();
    expect(sent).toMatch(/^inline:/);
    expect(await opened(session(sent, { storage }).s)).toMatchObject({
      layout: { name: 'The variant' },
      storedId: 'variant:twin',
      base: 'qwerty',
      startsUnsaved: false,
    });
    expect(await opened(session('custom:twin', { storage }).s)).toMatchObject({
      layout: { name: 'The custom one' },
      storedId: 'twin',
      base: null,
    });
  });

  it('opens a draft another tab made as the variant, with edits not saved', async () => {
    const storage = await twins();
    const first = session('variant:twin', { storage });
    const state = await opened(first.s);
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link()) as string;

    expect(await opened(session(draft, { storage }).s)).toMatchObject({
      storedId: 'variant:twin',
      base: 'qwerty',
      startsUnsaved: true,
    });
  });

  it('opens a draft of its own tab again as the variant, after a reload', async () => {
    const storage = await twins();
    const first = session('variant:twin', { storage });
    const state = await opened(first.s);
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link()) as string;
    first.s.dispose();

    const again = session(draft, { storage, drafts: first.drafts });
    expect(await opened(again.s)).toMatchObject({
      storedId: 'variant:twin',
      base: 'qwerty',
      startsUnsaved: true,
    });
  });

  it('is a layout of its own where the variant is not stored, though a custom layout has the id', async () => {
    const sent = session('variant:twin', { storage: await twins() });
    await opened(sent.s);
    const elsewhere = new MemoryStorage();
    await seed(elsewhere, 'qwerty', 'twin', { name: 'Someone else’s' });

    const { s } = session(sent.link.current(), { storage: elsewhere });
    expect(await opened(s)).toMatchObject({
      layout: { name: 'The variant' },
      storedId: null,
      base: null,
      source: null,
      startsUnsaved: false,
    });
    expect(await s.newVariant((await opened(s)).layout)).toMatchObject({ ok: false });
    expect(await elsewhere.list('variants')).toEqual([]);
  });

  it('is the variant once storage has it, as when signing in brings it', async () => {
    const sent = session('variant:twin', { storage: await twins() });
    await opened(sent.s);
    const storage = new MemoryStorage();
    const { s } = session(sent.link.current(), { storage });
    expect(await opened(s)).toMatchObject({ storedId: null });
    await seedVariant(storage, 'twin', { base: 'qwerty', name: 'The variant' });

    expect(await s.recognize()).toBe('variant:twin');
    expect(s.getState()).toMatchObject({ storedId: 'variant:twin', base: 'qwerty' });
  });

  it('says why one that is not stored will not open by its id', async () => {
    const { s } = session('variant:gone');
    expect(await settled(s)).toMatchObject({
      status: 'failed',
      error: 'variant gone is not saved here',
    });
  });
});

/** This browser's storage, signed out, as the app has it: a save says which version it edits. */
const browser = () => new CompositeStorage(new MemoryStorage(), null, memoryMarks());

describe('Saving a variant', () => {
  const stored = async (storage: StorageAdapter, id: string) =>
    (await storage.get('variants', id))?.doc as { base: string; layout: Layout } | undefined;

  it.each(['qwerty', 'community:breeze', 'custom:mine'])(
    'goes over the variant of %s itself, and makes no custom layout',
    async (base) => {
      const storage = browser();
      await seedVariant(storage, 'v', { base, name: 'Mine' });
      const { s, link } = session('variant:v', { storage });
      const edited = { ...withCedilla((await opened(s)).layout), name: 'Mine, renamed' };
      s.edited(edited, true);

      expect(await s.save(edited)).toEqual({ ok: true, id: 'variant:v', leftBehind: false });
      s.edited(edited, false);

      expect((await storage.list('variants')).map((e) => [e.id, e.name, e.base])).toEqual([
        ['v', 'Mine, renamed', base],
      ]);
      expect((await stored(storage, 'v'))?.layout.id).toBe('variant:v');
      expect(await storage.list('layouts')).toEqual([]);
      expect(s.getState()).toMatchObject({
        storedId: 'variant:v',
        base,
        pickedRef: 'variant:v',
      });
      expect((await carried(link.current()))?.id).toBe('variant:v');
    },
  );

  it('goes over it from its draft too, after a reload and in another tab', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Mine' });
    const first = session('variant:v', { storage });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link()) as string;
    first.s.dispose();

    const reloaded = session(draft, { storage, drafts: first.drafts });
    const again = { ...(await opened(reloaded.s)).layout, description: 'after a reload' };
    expect(await reloaded.s.save(again)).toMatchObject({ ok: true, id: 'variant:v' });
    expect((await stored(storage, 'v'))?.layout.description).toBe('after a reload');

    const other = session(draft, { storage });
    const there = { ...(await opened(other.s)).layout, description: 'in another tab' };
    expect(await other.s.save(there)).toMatchObject({ ok: true, id: 'variant:v' });
    expect((await stored(storage, 'v'))?.layout.description).toBe('in another tab');
    expect(await storage.list('variants')).toHaveLength(1);
    expect(await storage.list('layouts')).toEqual([]);
  });

  it('is an edit of what it saved, for the next save', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Mine' });
    const { s } = session('variant:v', { storage });
    const { layout } = await opened(s);
    for (const description of ['one', 'two', 'three']) {
      expect(await s.save({ ...layout, description })).toMatchObject({ ok: true });
    }
    expect((await stored(storage, 'v'))?.layout.description).toBe('three');
  });

  it('is refused where another tab saved it since it was opened, and what that saved is kept', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Mine' });
    const one = session('variant:v', { storage }).s;
    const two = session('variant:v', { storage }).s;
    const { layout } = await opened(one);
    await opened(two);
    expect(await one.save({ ...layout, description: 'first' })).toMatchObject({ ok: true });

    expect(await two.save({ ...layout, description: 'second' })).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
    expect((await stored(storage, 'v'))?.layout.description).toBe('first');
  });

  it('makes one deleted meanwhile again, on the base it had, as a custom layout is', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Mine' });
    const first = session('variant:v', { storage });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link()) as string;
    first.s.dispose();
    await storage.delete('variants', 'v');

    // The tab that has the draft knows what it is of, though storage has it no more.
    const reloaded = session(draft, { storage, drafts: first.drafts });
    const { layout } = await opened(reloaded.s);
    expect(await reloaded.s.save(layout)).toMatchObject({ ok: true, id: 'variant:v' });
    expect(await variantsIn(storage)).toEqual([{ name: 'Mine', base: 'custom:mine' }]);
  });
});

describe('When the layout variants are of changes', () => {
  const text = async (storage: StorageAdapter, id: string) =>
    JSON.stringify((await storage.get('variants', id))?.doc);

  it('leaves them as they are where it is edited and saved under its name', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const before = await text(storage, 'v');
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    expect(await s.save(withCedilla(layout))).toMatchObject({ ok: true, id: 'mine' });
    expect(await text(storage, 'v')).toBe(before);
  });

  it('takes them along where it is renamed, as they are but for what they are of', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'custom:mine', name: 'Tighter' });
    await seedVariant(storage, 'x', { base: 'qwerty', name: 'Another’s' });
    const before = (await storage.get('variants', 'v'))?.doc.layout;
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    expect(await s.save({ ...layout, name: 'Ours' })).toEqual({
      ok: true,
      id: 'ours',
      leftBehind: false,
    });

    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['ours']);
    expect(await variantsIn(storage)).toEqual([
      { name: 'Another’s', base: 'qwerty' },
      { name: 'Looser', base: 'custom:ours' },
      { name: 'Tighter', base: 'custom:ours' },
    ]);
    expect((await storage.get('variants', 'v'))?.doc.layout).toEqual(before);
  });

  it('does not take up those left of another that went by its new name', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'custom:ours', name: 'Left behind' });
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    // Saved again under its own name it stays where it is, its own variants being no reason to move.
    expect(await s.save(layout)).toMatchObject({ ok: true, id: 'mine' });
    expect(await s.save({ ...layout, name: 'Ours' })).toMatchObject({ ok: true, id: 'ours-2' });
    expect(await variantsIn(storage)).toEqual([
      { name: 'Left behind', base: 'custom:ours' },
      { name: 'Looser', base: 'custom:ours-2' },
    ]);
  });

  it('keeps its old copy, and says so, where one cannot be taken along', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'custom:mine', name: 'Tighter' });
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    const put = storage.put.bind(storage);
    storage.put = async (collection, id, ...rest) => {
      if (id === 'w') throw new Error('no room');
      return put(collection, id, ...rest);
    };
    expect(await s.save({ ...layout, name: 'Ours' })).toMatchObject({ ok: true, leftBehind: true });
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual(['mine', 'ours']);
    expect(await variantsIn(storage)).toEqual([
      { name: 'Looser', base: 'custom:ours' },
      { name: 'Tighter', base: 'custom:mine' },
    ]);
  });

  it('takes along those it knows of where the account cannot be listed, and keeps the old copy', async () => {
    const listedWhole = (collection: string) => collection !== 'variants';
    const storage = syncingStorage(fakeSync({ listedWhole }));
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    expect(await s.save({ ...layout, name: 'Ours' })).toMatchObject({ ok: true, leftBehind: true });
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
  });

  it('takes them along where the renamed copy is not in the account yet, though the old one stays', async () => {
    const unsentToAccount = (collection: string) => collection === 'layouts';
    const storage = syncingStorage(fakeSync({ unsentToAccount }));
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { s } = session('custom:mine', { storage });
    const { layout } = await opened(s);
    expect(await s.save({ ...layout, name: 'Ours' })).toMatchObject({ ok: true, leftBehind: true });
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual(['mine', 'ours']);
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
  });

  it('does not stand in the way of a save of one open meanwhile, which stays with it', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { s } = session('variant:v', { storage });
    const { layout } = await opened(s);
    // Renamed in another tab.
    const other = session('custom:mine', { storage }).s;
    await other.save({ ...(await opened(other)).layout, name: 'Ours' });

    expect(await s.save(withCedilla(layout))).toMatchObject({ ok: true });
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
    expect(s.getState()).toMatchObject({ base: 'custom:ours' });
    expect(await s.save(layout)).toMatchObject({ ok: true });
  });

  it('nor of a save of a draft made before, opened again in its tab', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const first = session('variant:v', { storage });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link()) as string;
    first.s.dispose();
    await moveVariants(storage, 'custom:mine', 'custom:ours');

    const reloaded = session(draft, { storage, drafts: first.drafts });
    const { layout } = await opened(reloaded.s);
    expect(await reloaded.s.save(layout)).toMatchObject({ ok: true });
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:ours' }]);
  });

  it('makes a new variant of one whose layout moved meanwhile beside it, where it is now', async () => {
    const storage = browser();
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { s } = session('variant:v', { storage });
    const { layout } = await opened(s);
    await moveVariants(storage, 'custom:mine', 'custom:ours');
    expect(await s.newVariant({ ...layout, name: 'Tighter' })).toMatchObject({ ok: true });
    expect(await variantsIn(storage)).toEqual([
      { name: 'Looser', base: 'custom:ours' },
      { name: 'Tighter', base: 'custom:ours' },
    ]);
  });

  it('keeps them where a copy is made of it, which has none, by Save as copy or by Save', async () => {
    const storage = browser();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'qwerty', name: 'Tighter' });
    const mine = session('custom:mine', { storage }).s;
    expect(
      await mine.duplicate({ ...(await opened(mine)).layout, name: 'Mine copy' }),
    ).toMatchObject({ ok: true, id: 'mine-copy' });
    const qwerty = session('qwerty', { storage }).s;
    expect(await qwerty.save((await opened(qwerty)).layout)).toMatchObject({ ok: true });
    expect(await variantsIn(storage)).toEqual([
      { name: 'Looser', base: 'custom:mine' },
      { name: 'Tighter', base: 'qwerty' },
    ]);
  });
});
