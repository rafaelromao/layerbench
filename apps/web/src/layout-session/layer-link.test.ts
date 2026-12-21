import type { Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { MemoryLink } from '../test/memory-link.js';
import {
  addressLayerOn,
  type DraftStepInput,
  draftStep,
  type LayerEditor,
  LayerLink,
  publishedAt,
  resolveLayer,
} from './layer-link.js';
import type { DraftLayer } from './session.js';

/**
 * Analyze's selected layer, paired with the link: the half of the protocol the editor keeps
 * (`LayerLink`). The tables hold its rules as they stood inline in `Workbench.tsx` before they
 * were taken out of it; each row's outcome is what that code gave.
 */

/** A layout with these layers, by id, and nothing else the pairing reads. */
const fixture = (...ids: string[]): Layout => ({
  format: 'layerbench/layout@1',
  name: 'Fixture',
  geometry: { preset: 'fixture' },
  keys: { space: 'k0' },
  layers: ids.map((id) => ({ id, bindings: {} })),
});

/** The layout the address was last known to name. */
const PUBLISHED = fixture('first', 'second', 'third');
const ADDED = fixture('first', 'second', 'third', 'added');
const REORDERED = fixture('first', 'third', 'second');
const SECOND_REMOVED = fixture('first', 'third');
const THIRD_REMOVED = fixture('first', 'second');

describe('resolveLayer: the layer a draft puts the address on', () => {
  const local = (layout: Layout, id: string, history: number) => ({ layout, id, history });
  it.each([
    {
      name: 'the same layer, still in its place',
      local: null,
      published: PUBLISHED,
      layout: ADDED,
      previous: 1,
      expected: 1,
    },
    {
      name: 'the same layer, moved',
      local: null,
      published: PUBLISHED,
      layout: REORDERED,
      previous: 1,
      expected: 2,
    },
    {
      name: 'a layer removed since',
      local: null,
      published: PUBLISHED,
      layout: SECOND_REMOVED,
      previous: 1,
      expected: undefined,
    },
    {
      name: 'an index past the published layout',
      local: null,
      published: PUBLISHED,
      layout: ADDED,
      previous: 3,
      expected: undefined,
    },
    {
      name: 'no layout published',
      local: null,
      published: null,
      layout: ADDED,
      previous: 1,
      expected: undefined,
    },
    {
      name: 'a layer kept local on this layout, in this history step, first',
      local: local(REORDERED, 'second', 4),
      published: PUBLISHED,
      layout: REORDERED,
      previous: 0,
      expected: 2,
    },
    {
      name: 'a layer kept local on another layout object goes by the published one',
      local: local(fixture('first', 'third', 'second'), 'second', 4),
      published: PUBLISHED,
      layout: REORDERED,
      previous: 0,
      expected: 0,
    },
    {
      name: 'a layer kept local in another history step goes by the published one',
      local: local(REORDERED, 'second', 3),
      published: PUBLISHED,
      layout: REORDERED,
      previous: 0,
      expected: 0,
    },
  ])('$name', ({ local, published, layout, previous, expected }) => {
    expect(resolveLayer({ local, published }, layout, 4, previous)).toBe(expected);
  });
});

describe("addressLayerOn: where the address's layer lands on the layout edited", () => {
  it.each([
    {
      name: 'the same layer in its place',
      published: PUBLISHED,
      layout: ADDED,
      address: 1,
      expected: { layer: 1, local: false },
    },
    {
      name: 'the same layer moved: kept local, the address still names it',
      published: PUBLISHED,
      layout: REORDERED,
      address: 1,
      expected: { layer: 2, local: true },
    },
    {
      name: 'the last layer moved down by a removal',
      published: PUBLISHED,
      layout: SECOND_REMOVED,
      address: 2,
      expected: { layer: 1, local: true },
    },
    {
      name: 'a layer removed: the last one, kept local',
      published: PUBLISHED,
      layout: THIRD_REMOVED,
      address: 2,
      expected: { layer: 1, local: true },
    },
    {
      name: 'a layer removed whose index is still there',
      published: PUBLISHED,
      layout: SECOND_REMOVED,
      address: 1,
      expected: { layer: 1, local: false },
    },
    {
      name: 'a layer added since, named by its index',
      published: PUBLISHED,
      layout: ADDED,
      address: 3,
      expected: { layer: 3, local: false },
    },
    {
      name: 'past every layer: the last one, written back',
      published: PUBLISHED,
      layout: ADDED,
      address: 5,
      expected: { layer: 3, local: false },
    },
    {
      name: 'no layout published, an index the layout has',
      published: null,
      layout: ADDED,
      address: 1,
      expected: { layer: 1, local: false },
    },
    {
      name: 'no layout published, an index it had but the layout lacks: kept local',
      published: null,
      layout: THIRD_REMOVED,
      address: 2,
      expected: { layer: 1, local: true },
    },
    {
      name: 'no layout published, an index past what it had: written back',
      published: null,
      layout: THIRD_REMOVED,
      address: 4,
      expected: { layer: 1, local: false },
    },
  ])('$name', ({ published, layout, address, expected }) => {
    expect(
      addressLayerOn({ published, publishedCount: 3 }, layout, layout.layers.length, address),
    ).toEqual(expected);
  });
});

describe("publishedAt: whether the address's plain index still names this layer", () => {
  it.each([
    {
      name: 'the same layer in its place',
      published: PUBLISHED,
      layout: ADDED,
      layer: 1,
      expected: true,
    },
    { name: 'no layout published', published: null, layout: ADDED, layer: 1, expected: false },
    {
      name: 'a reorder not published',
      published: PUBLISHED,
      layout: REORDERED,
      layer: 1,
      expected: false,
    },
    { name: 'a layer added since', published: PUBLISHED, layout: ADDED, layer: 3, expected: false },
    {
      name: 'a layer removed since',
      published: PUBLISHED,
      layout: THIRD_REMOVED,
      layer: 2,
      expected: false,
    },
    {
      name: 'past both layouts: nothing to tell them apart',
      published: PUBLISHED,
      layout: ADDED,
      layer: 5,
      expected: true,
    },
  ])('$name', ({ published, layout, layer, expected }) => {
    expect(publishedAt(published, layout, layer)).toBe(expected);
  });
});

describe('draftStep: what an edit of the layout hands the session', () => {
  const base: DraftStepInput = {
    dirty: true,
    changed: true,
    paired: false,
    published: true,
    layer: 1,
    addressLayer: 1,
    count: 3,
    publishedCount: 3,
    opened: false,
  };
  it.each<{ name: string; input: Partial<DraftStepInput>; expected: ReturnType<typeof draftStep> }>(
    [
      {
        name: 'a clean layout, unchanged, while paired',
        input: { dirty: false, changed: false, paired: true },
        expected: 'edit',
      },
      { name: 'a clean layout, changed', input: { dirty: false }, expected: 'edit' },
      { name: 'a change while paired', input: { paired: true }, expected: 'pair' },
      { name: 'a change with no layout published', input: { published: false }, expected: 'pair' },
      { name: "a change off the address's layer", input: { layer: 2 }, expected: 'pair' },
      { name: 'a change of the layer count', input: { count: 4 }, expected: 'pair' },
      { name: "a change on the address's layer, nothing else moved", input: {}, expected: 'edit' },
      { name: 'no change', input: { changed: false, layer: 2 }, expected: 'none' },
      {
        name: 'no change, back to the layout opened',
        input: { changed: false, opened: true },
        expected: 'edit',
      },
      { name: 'no change while paired', input: { changed: false, paired: true }, expected: 'none' },
      {
        name: 'no change while paired, back to the layout opened',
        input: { changed: false, paired: true, opened: true },
        expected: 'none',
      },
    ],
  )('$name', ({ input, expected }) => {
    expect(draftStep({ ...base, ...input })).toBe(expected);
  });
});

/** The editor as a row sets it: a layout, its selected layer, and whether it is unsaved. */
const editing = (layout: Layout, layer: number, dirty = true): LayerEditor => ({
  layout,
  layer,
  count: layout.layers.length,
  dirty,
});

/**
 * A `LayerLink` as Workbench makes it, on `PUBLISHED` as opened, with the address on `layer`:
 * the editor and the history count are what the test last set, and what the link selects in the
 * editor and writes as the address's layer is noted, in order. A layer written waits for the test
 * to say whether the address took it.
 */
function opened(layer = 0) {
  const calls: string[] = [];
  const answers: ((accepted: boolean) => void)[] = [];
  const h = {
    editor: editing(PUBLISHED, layer, false),
    history: 0,
    address: { layoutRef: 'inline:opened', layer },
    calls,
    select: (layer: number) => {
      calls.push(`select ${layer}`);
    },
    setLayer: (layer: number) => {
      calls.push(`write layer ${layer}`);
      return new Promise<boolean>((resolve) => answers.push(resolve));
    },
    /** The address's answer to the oldest layer written and not yet answered. */
    async answer(accepted: boolean) {
      answers.shift()?.(accepted);
      await Promise.resolve();
    },
    link: undefined as unknown as LayerLink,
    /** The draft effect's step, on the editor as it is now. */
    draft: () => h.link.draft(h.editor, h.address.layer, PUBLISHED, h.select),
    /** The address effect's step, on the editor and the address as they are now. */
    follow: () => h.link.followAddress(h.editor, h.address, h.history, h.select, h.setLayer),
  };
  h.link = new LayerLink(
    { editor: () => h.editor, history: () => h.history },
    { edited: PUBLISHED, published: PUBLISHED, address: h.address, layerHistory: 0 },
  );
  return h;
}

/** The selection a draft step paired, or a failure when it paired none. */
function pairedIn(step: ReturnType<LayerLink['draft']>): DraftLayer {
  const selection = step?.draft?.selection;
  if (!selection) throw new Error('the step paired no selection');
  return selection;
}

describe('LayerLink: the draft step', () => {
  it('hands a clean layout as an edit with no draft update, and takes it as published', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0, false);
    expect(h.draft()).toEqual({ unsaved: false, draft: undefined });
    expect(h.link.publishedAt(REORDERED, 1)).toBe(true);
    expect(h.calls).toEqual([]);
  });

  it('forgets a paired selection and a layer kept local once the layout is clean', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    pairedIn(h.draft());
    h.link.selectLocal(PUBLISHED, 2);
    h.editor = editing(PUBLISHED, 0, false);
    h.draft();
    expect(h.link.paired).toBe(false);
    // Unsaved again on the very layout opened: its draft goes by the published layout alone.
    h.editor = editing(PUBLISHED, 0);
    expect(h.draft()?.draft?.resolveLayer?.(0)).toBe(0);
  });

  it("hands an edit on the address's layer as a draft update with no selection, and nothing twice", () => {
    const h = opened();
    h.editor = editing(fixture('first', 'second', 'third'), 0);
    const step = h.draft();
    expect(step?.unsaved).toBe(true);
    expect(Object.keys(step?.draft ?? {}).sort()).toEqual(['published', 'resolveLayer']);
    expect(step?.draft?.resolveLayer?.(2)).toBe(2);
    expect(h.draft()).toBeNull();
    expect(h.link.paired).toBe(false);
  });

  it('pairs the selection of a layer added, and hands nothing more while it waits', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const step = h.draft();
    const selection = pairedIn(step);
    expect(step?.unsaved).toBe(true);
    expect(selection).toMatchObject({ layer: 3, count: 4 });
    expect(selection.current()).toBe(true);
    expect(h.link.paired).toBe(true);
    expect(h.draft()).toBeNull();
  });

  it("pairs the selection of an edit off the address's layer, though the count is the same", () => {
    const h = opened();
    h.editor = editing(fixture('first', 'second', 'third'), 2);
    const step = h.draft();
    expect(step?.unsaved).toBe(true);
    expect(pairedIn(step)).toMatchObject({ layer: 2, count: 3 });
    expect(h.link.paired).toBe(true);
  });

  it('pairs every change while a selection waits, the selection made last the current one', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const first = pairedIn(h.draft());
    h.editor = editing(fixture('first', 'second', 'third', 'added'), 3);
    const second = pairedIn(h.draft());
    expect(first.current()).toBe(false);
    expect(second.current()).toBe(true);
  });

  it('ignores the settle of a selection paired before, though the editor is back on its layout and layer', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const first = pairedIn(h.draft());
    h.editor = editing(fixture('first', 'second', 'third', 'added'), 3);
    pairedIn(h.draft());
    // Undo puts the very layout of the first selection back, and it pairs again.
    h.editor = editing(ADDED, 3);
    const again = pairedIn(h.draft());
    first.settled(0);
    expect(h.calls).toEqual([]);
    expect(h.link.paired).toBe(true);
    again.settled(0);
    expect(h.calls).toEqual(['select 0']);
    expect(h.link.paired).toBe(false);
  });

  it('takes a paired selection for stale after a history step, though it still settles while paired', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const selection = pairedIn(h.draft());
    h.history += 1;
    expect(selection.current()).toBe(false);
    selection.settled(1);
    expect(h.calls).toEqual(['select 1']);
  });

  it('lets a settle go once the editor has moved on, selecting nothing', () => {
    for (const moved of [
      editing(ADDED, 1),
      editing(fixture('first', 'second', 'third', 'added'), 3),
    ]) {
      const h = opened();
      h.editor = editing(ADDED, 3);
      const selection = pairedIn(h.draft());
      h.editor = moved;
      selection.settled(0);
      expect(h.calls).toEqual([]);
      expect(h.link.paired).toBe(false);
    }
  });

  it('selects nothing when a selection settles on its own layer', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const selection = pairedIn(h.draft());
    selection.settled(3);
    expect(h.calls).toEqual([]);
    expect(h.link.paired).toBe(false);
  });

  it('puts the editor on the layer a selection settles on, not kept local', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const step = h.draft();
    pairedIn(step).settled(1);
    expect(h.calls).toEqual(['select 1']);
    expect(h.link.paired).toBe(false);
    expect(step?.draft?.resolveLayer?.(2)).toBe(2);
  });

  it('keeps the last layer local when a selection settles past the layers the editor has', () => {
    const h = opened(2);
    h.editor = editing(THIRD_REMOVED, 1);
    const step = h.draft();
    pairedIn(step).settled(2);
    expect(h.calls).toEqual(['select 1']);
    expect(h.link.paired).toBe(false);
    // The draft resolves any layer to the one kept local, until a history step.
    expect(step?.draft?.resolveLayer?.(0)).toBe(1);
    h.history += 1;
    expect(step?.draft?.resolveLayer?.(0)).toBe(0);
  });

  it('takes the layout of a draft the address took as the published one', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0);
    const step = h.draft();
    expect(step?.draft?.selection).toBeUndefined();
    expect(h.link.publishedAt(REORDERED, 1)).toBe(false);
    step?.draft?.published();
    expect(h.link.publishedAt(REORDERED, 1)).toBe(true);
  });

  it('takes the layout of an older draft as published again when its report comes late', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0);
    const older = h.draft();
    h.editor = editing(fixture('first', 'second', 'third'), 0);
    const newer = h.draft();
    newer?.draft?.published();
    older?.draft?.published();
    expect(h.link.publishedAt(REORDERED, 1)).toBe(true);
  });

  it("resolves the address's layer on the layout published when asked, not when the draft was made", () => {
    const h = opened();
    const edited = fixture('first', 'second', 'third');
    h.editor = editing(edited, 0);
    const step = h.draft();
    h.editor = editing(REORDERED, 0);
    h.draft()?.draft?.published();
    expect(step?.draft?.resolveLayer?.(1)).toBe(2);
  });

  it('starts on the layout opened: a first unsaved step on it, off the address, is an edit', () => {
    const h = opened();
    h.editor = editing(PUBLISHED, 2);
    const step = h.draft();
    expect(step?.unsaved).toBe(true);
    expect(step?.draft?.selection).toBeUndefined();
  });
});

describe('LayerLink: a paired draft through the link', () => {
  /** The session writes `step`'s draft to the link as `ref`; what it reports lands in microtasks. */
  const write = (link: MemoryLink, ref: string, step: ReturnType<LayerLink['draft']>) => {
    link.write(ref, 'edit', undefined, false, step?.draft);
  };

  it('puts the editor back on the layer the address keeps when the selected one does not fit', async () => {
    const h = opened();
    const link = new MemoryLink('inline:opened', 0, {
      tooLong: (search) => search.layer !== undefined,
    });
    h.editor = editing(ADDED, 3);
    write(link, 'inline:added', h.draft());
    expect(h.calls).toEqual([]);
    await Promise.resolve();
    expect(h.calls).toEqual(['select 0']);
    expect(h.link.paired).toBe(false);
    expect(link.address).toEqual({ layout: 'inline:added' });
  });

  it('ignores a settle that lands after a later step paired again, as each lands in a microtask', async () => {
    const h = opened();
    const link = new MemoryLink('inline:opened', 0, {
      tooLong: (search) => search.layout === 'inline:added' && search.layer !== undefined,
    });
    h.editor = editing(ADDED, 3);
    write(link, 'inline:added', h.draft());
    h.editor = editing(fixture('first', 'second', 'third', 'added'), 3);
    write(link, 'inline:another', h.draft());
    // Undo, before either settle lands: the first selection's very layout and layer again.
    h.editor = editing(ADDED, 3);
    h.address = { ...h.address, layer: link.layer };
    write(link, 'inline:added', h.draft());
    await new Promise((resolve) => setTimeout(resolve));
    expect(h.calls).toEqual([]);
    expect(h.link.paired).toBe(false);
  });
});

describe('LayerLink: the address step', () => {
  it('runs after the draft step of the same commit, which has paired the selection: nothing written', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    pairedIn(h.draft());
    h.follow();
    expect(h.calls).toEqual([]);
  });

  it('would write the layer ahead of its draft if it ran first', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    h.follow();
    expect(h.calls).toEqual(['write layer 3']);
  });

  it('follows the address to the same layer moved, kept local, the address unwritten', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0);
    h.draft();
    h.address = { ...h.address, layer: 1 };
    h.history = 1;
    h.follow();
    expect(h.calls).toEqual(['select 2']);
    expect(h.link.addressLayer).toBe(1);
    // Kept local: the editor on it is not written to the address.
    h.editor = editing(REORDERED, 2);
    h.follow();
    expect(h.calls).toEqual(['select 2']);
  });

  it('drops a paired selection and follows a history step that leaves the layer as it was', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const selection = pairedIn(h.draft());
    h.history = 1;
    h.follow();
    expect(h.link.paired).toBe(false);
    expect(h.calls).toEqual(['select 0']);
    selection.settled(0);
    expect(h.calls).toEqual(['select 0']);
  });

  it('writes back the last layer for an address past every layer, and selects nothing it is on', () => {
    const h = opened();
    h.address = { ...h.address, layer: 5 };
    h.follow();
    expect(h.calls).toEqual(['select 2', 'write layer 2']);
    const again = opened(1);
    again.address = { ...again.address, layer: 0 };
    again.editor = editing(PUBLISHED, 0, false);
    again.follow();
    expect(again.calls).toEqual([]);
  });

  it('forgets the published layout when the address falls back from a draft to the saved layout', () => {
    const h = opened(1);
    h.editor = editing(fixture('first', 'second', 'third'), 1);
    h.address = { layoutRef: 'inline:draft', layer: 1 };
    h.follow();
    h.address = { layoutRef: 'custom:saved', layer: 0 };
    h.follow();
    expect(h.calls).toEqual([]);
    expect(h.link.addressLayer).toBe(0);
    expect(h.link.publishedAt(h.editor.layout, 1)).toBe(false);
    // With nothing published, the next change pairs its selection.
    h.editor = editing(fixture('first', 'second', 'third'), 0);
    expect(h.draft()?.draft?.selection).toBeDefined();
  });

  it("writes the editor's layer when the address names another, and puts the board back if refused", async () => {
    const h = opened();
    h.editor = editing(PUBLISHED, 2, false);
    h.follow();
    expect(h.calls).toEqual(['write layer 2']);
    await h.answer(false);
    expect(h.calls).toEqual(['write layer 2', 'select 0']);
  });

  it('leaves the board where the editor moved it, or where the address took it', async () => {
    const moved = opened();
    moved.editor = editing(PUBLISHED, 2, false);
    moved.follow();
    moved.editor = editing(PUBLISHED, 1, false);
    await moved.answer(false);
    expect(moved.calls).toEqual(['write layer 2']);
    const taken = opened();
    taken.editor = editing(PUBLISHED, 2, false);
    taken.follow();
    await taken.answer(true);
    expect(taken.calls).toEqual(['write layer 2']);
  });

  it("does not write the editor's layer while it is paired, kept local, or nothing is published", () => {
    const paired = opened();
    paired.editor = editing(ADDED, 3);
    pairedIn(paired.draft());
    paired.editor = editing(ADDED, 2);
    paired.follow();
    expect(paired.calls).toEqual([]);

    const local = opened();
    local.link.selectLocal(PUBLISHED, 2);
    local.editor = editing(PUBLISHED, 2, false);
    local.follow();
    expect(local.calls).toEqual([]);

    const unpublished = opened(1);
    unpublished.editor = editing(PUBLISHED, 1);
    unpublished.address = { layoutRef: 'inline:draft', layer: 1 };
    unpublished.follow();
    unpublished.address = { layoutRef: 'custom:saved', layer: 1 };
    unpublished.follow();
    unpublished.editor = editing(PUBLISHED, 2);
    unpublished.follow();
    expect(unpublished.calls).toEqual([]);
  });

  it("starts on the address's layer as given, past the editor's layers: its own layer is written", async () => {
    const h = opened(5);
    h.editor = editing(PUBLISHED, 2, false);
    h.follow();
    await h.answer(false);
    expect(h.calls).toEqual(['write layer 2', 'select 2']);
  });

  it('puts the board back on the address layer as it is when the refusal lands', async () => {
    const h = opened();
    h.editor = editing(PUBLISHED, 2);
    h.address = { layoutRef: 'inline:draft', layer: 0 };
    h.follow();
    h.address = { layoutRef: 'custom:saved', layer: 1 };
    h.follow();
    await h.answer(false);
    expect(h.calls).toEqual(['write layer 2', 'select 1']);
  });

  it('takes the layer and the history step with a fallback, and leaves a waiting pair', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    pairedIn(h.draft());
    h.address = { layoutRef: 'inline:draft', layer: 0 };
    h.follow();
    h.history = 1;
    h.address = { layoutRef: 'custom:saved', layer: 2 };
    h.follow();
    expect(h.link.paired).toBe(true);
    expect(h.link.addressLayer).toBe(2);
    // The same address again, with no further step through history, is no change.
    h.follow();
    expect(h.link.paired).toBe(true);
    expect(h.calls).toEqual([]);
  });

  it('leaves a layer kept local with a fallback', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0);
    const step = h.draft();
    h.link.selectLocal(REORDERED, 1);
    h.address = { layoutRef: 'inline:draft', layer: 0 };
    h.follow();
    h.address = { layoutRef: 'custom:saved', layer: 0 };
    h.follow();
    expect(step?.draft?.resolveLayer?.(0)).toBe(1);
  });

  it('drops a waiting pair and a layer kept local when the address names another layer', () => {
    const h = opened();
    h.editor = editing(ADDED, 3);
    const step = h.draft();
    const selection = pairedIn(step);
    h.link.selectLocal(ADDED, 2);
    h.address = { ...h.address, layer: 1 };
    h.follow();
    expect(h.calls).toEqual(['select 1']);
    expect(selection.current()).toBe(false);
    selection.settled(0);
    expect(h.calls).toEqual(['select 1']);
    expect(step?.draft?.resolveLayer?.(0)).toBe(0);
  });
});

describe('LayerLink: the board handlers', () => {
  it('keeps a layer selected locally on its layout until a history step', () => {
    const h = opened();
    h.editor = editing(REORDERED, 0);
    const step = h.draft();
    h.link.selectLocal(REORDERED, 1);
    expect(step?.draft?.resolveLayer?.(0)).toBe(1);
    h.history = 1;
    expect(step?.draft?.resolveLayer?.(0)).toBe(0);
  });

  it("tells whether a selection waits, the address's layer, and whether its index is safe", () => {
    const h = opened(1);
    expect(h.link.paired).toBe(false);
    expect(h.link.addressLayer).toBe(1);
    expect(h.link.publishedAt(REORDERED, 1)).toBe(false);
    expect(h.link.publishedAt(ADDED, 1)).toBe(true);
    h.editor = editing(ADDED, 3);
    h.draft();
    expect(h.link.paired).toBe(true);
  });
});
