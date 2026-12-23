import type { Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import {
  carried,
  opened,
  seed,
  session,
  settled,
  withCedilla,
} from '../test/layout-session.js';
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
