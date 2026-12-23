import type { Layout, StorageAdapter } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { CompositeStorage } from '../storage/composite.js';
import { carried, opened, seed, session, settled, withCedilla } from '../test/layout-session.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { seedVariant, variantsIn } from '../test/variants.js';
import { variantId } from '../variants/ref.js';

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

describe('Saving a variant', () => {
  /** This browser's storage, signed out, as the app has it: a save says which version it edits. */
  const browser = () => new CompositeStorage(new MemoryStorage(), null, memoryMarks());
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
