import type { Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { carried, opened, session, withCedilla } from '../test/layout-session.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { variantsIn } from '../test/variants.js';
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
