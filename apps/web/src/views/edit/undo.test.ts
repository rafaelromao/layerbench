import {
  accentsCombo,
  type Binding,
  bundledLayout,
  compileLayout,
  getGeometryPreset,
  type Layout,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { type EditAction, editReducer } from './reducer.js';
import { initialUndoState, type UndoState, undoable } from './undo.js';

/** Qwerty reaching Accents by a combo too, as a Special layout does, for an edit to combos. */
const layout: Layout = {
  ...(bundledLayout('qwerty') as Layout),
  combos: [accentsCombo('base', getGeometryPreset('3x5+2'))],
};
const reducer = undoable(editReducer);
const start = (): UndoState => initialUndoState(layout, compileLayout(layout));

/** A binding put on one key of the base layer, as typing on the key does. */
const bind = (keyId: string, binding: Binding): EditAction => ({
  type: 'edit',
  edit: { kind: 'bind', layer: 'base', keys: [keyId], binding },
});

const symbolAt = (state: UndoState, keyId: string): unknown =>
  state.layout.layers[0].bindings[keyId];

describe('undo', () => {
  it('counts each layout it puts back, which an edit or a selection is not', () => {
    const before = start();
    const typed = reducer(before, bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const selected = reducer(typed, { type: 'keyClick', keyId: 'LHI' });
    expect(selected.restores).toBe(0);

    const undone = reducer(selected, { type: 'undo' });
    expect(undone.restores).toBe(1);
    expect(reducer(undone, { type: 'redo' }).restores).toBe(2);
    // Nothing to take back is nothing put back.
    expect(reducer(before, { type: 'undo' }).restores).toBe(0);
  });

  it('takes back an edit and puts it forward again', () => {
    const before = start();
    const typed = reducer(before, bind('LHM', { kind: 'kp', symbol: 'ç' }));
    expect(symbolAt(typed, 'LHM')).toEqual({ kind: 'kp', symbol: 'ç' });

    const undone = reducer(typed, { type: 'undo' });
    expect(symbolAt(undone, 'LHM')).toEqual(symbolAt(before, 'LHM'));

    const redone = reducer(undone, { type: 'redo' });
    expect(symbolAt(redone, 'LHM')).toEqual({ kind: 'kp', symbol: 'ç' });
  });

  it('takes back the destructive gestures editing in place adds', () => {
    const before = start();
    const cleared = reducer(before, bind('LHM', { kind: 'none' }));
    expect(cleared.layout.layers[0].bindings.LHM).toEqual({ kind: 'none' });
    expect(symbolAt(reducer(cleared, { type: 'undo' }), 'LHM')).toEqual(symbolAt(before, 'LHM'));

    const copied = reducer(before, {
      type: 'dropKey',
      from: 'LHM',
      to: 'LHI',
      mode: 'copy',
    });
    expect(symbolAt(copied, 'LHI')).toEqual(symbolAt(before, 'LHM'));
    expect(symbolAt(reducer(copied, { type: 'undo' }), 'LHI')).toEqual(symbolAt(before, 'LHI'));
  });

  it('records nothing for an action that does not change the layout', () => {
    const selected = reducer(reducer(start(), { type: 'keyClick', keyId: 'LHM' }), {
      type: 'setPanel',
      panel: 'layers',
    });
    expect(selected.past).toHaveLength(0);
    expect(reducer(selected, { type: 'undo' })).toBe(selected);
  });

  it('turns back to the layer of the edit it takes back', () => {
    const romak = bundledLayout('magic-romak') as Layout;
    const typed = reducer(initialUndoState(romak, compileLayout(romak), 1), {
      type: 'edit',
      edit: {
        kind: 'bind',
        layer: romak.layers[1].id,
        keys: ['LHM'],
        binding: { kind: 'kp', symbol: 'ç' },
      },
    });
    const elsewhere = reducer(typed, { type: 'selectLayer', layer: 0 });
    expect(reducer(elsewhere, { type: 'undo' }).layer).toBe(1);
  });

  it('selects nothing that was not selected, however the edit it takes back was made', () => {
    const picked = reducer(start(), { type: 'keyClick', keyId: 'LHM' });
    // A move puts the selection away.
    const swapped = reducer(picked, { type: 'dropKey', from: 'LHM', to: 'LHI', mode: 'swap' });
    expect(swapped.selected).toBeNull();
    const undone = reducer(swapped, { type: 'undo' });
    expect(undone).toMatchObject({ selected: null, also: [], combo: null });
    // Nor does putting it forward again.
    const several = reducer(reducer(picked, { type: 'toggleSelect', keyId: 'LHI' }), {
      type: 'edit',
      edit: { kind: 'bind', layer: 'base', keys: ['LHM', 'LHI'], binding: { kind: 'none' } },
    });
    const closed = reducer(several, { type: 'deselect' });
    const back = reducer(closed, { type: 'undo' });
    expect(back).toMatchObject({ selected: null, also: [] });
    expect(reducer(back, { type: 'redo' })).toMatchObject({ selected: null, also: [] });
  });

  it('leaves the keys selected as they are, less those the layout come back to has not', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const picked = reducer(reducer(typed, { type: 'keyClick', keyId: 'LHI' }), {
      type: 'toggleSelect',
      keyId: 'LHR',
    });
    const undone = reducer(picked, { type: 'undo' });
    expect(undone).toMatchObject({ selected: 'LHI', also: ['LHR'] });
    expect(reducer(undone, { type: 'redo' })).toMatchObject({ selected: 'LHI', also: ['LHR'] });

    const gone = reducer({ ...picked, selected: 'nowhere' }, { type: 'undo' });
    expect(gone).toMatchObject({ selected: 'LHR', also: [] });
  });

  describe('with a combo open', () => {
    const two: Layout = {
      ...layout,
      combos: [
        ...(layout.combos ?? []),
        { ...accentsCombo('base', getGeometryPreset('3x5+2')), id: 'other', keys: ['LTR', 'LTM'] },
      ],
    };
    const twoCombos = (): UndoState => initialUndoState(two, compileLayout(two));
    const keysOpen = (state: UndoState) =>
      state.combo === null ? null : state.layout.combos?.[state.combo]?.keys;

    it('stays on the same one where the list come back to has it in another place', () => {
      const removed = reducer(twoCombos(), {
        type: 'edit',
        edit: { kind: 'removeCombo', combo: 0 },
      });
      const open = reducer(removed, { type: 'selectCombo', combo: 0 });
      expect(keysOpen(open)).toEqual(['LTR', 'LTM']);
      const undone = reducer(open, { type: 'undo' });
      expect(undone.combo).toBe(1);
      expect(keysOpen(undone)).toEqual(['LTR', 'LTM']);
      expect(keysOpen(reducer(undone, { type: 'redo' }))).toEqual(['LTR', 'LTM']);
    });

    it('stays on the one whose own change is taken back', () => {
      const open = reducer(twoCombos(), { type: 'selectCombo', combo: 1 });
      const changed = reducer(open, {
        type: 'edit',
        edit: { kind: 'updateCombo', combo: 1, keys: ['LTR', 'LTI'] },
      });
      expect(keysOpen(changed)).toEqual(['LTR', 'LTI']);
      const undone = reducer(changed, { type: 'undo' });
      expect(undone.combo).toBe(1);
      expect(keysOpen(undone)).toEqual(['LTR', 'LTM']);
    });

    it('stays on the same one when an edit that rewrote every combo is taken back', () => {
      const open = reducer(twoCombos(), { type: 'selectCombo', combo: 1 });
      const renamed = reducer(open, {
        type: 'edit',
        edit: { kind: 'renameLayer', layer: 'base', name: 'Main' },
      });
      expect(renamed.layout.combos?.[0]).not.toBe(open.layout.combos?.[0]);
      expect(reducer(renamed, { type: 'undo' }).combo).toBe(1);
    });

    it('stays on the same one when the edit taken back dropped another and rewrote it', () => {
      const base = twoCombos();
      const withNav = reducer(base, { type: 'edit', edit: { kind: 'addLayer', name: 'Nav' } });
      const nav = withNav.layout.layers.at(-1)?.id as string;
      const [first, second] = withNav.layout.combos ?? [];
      const spread: Layout = {
        ...withNav.layout,
        combos: [
          { ...first, layers: [nav] },
          { ...second, layers: ['base', nav] },
        ],
      };
      const removed = reducer(initialUndoState(spread, compileLayout(spread)), {
        type: 'edit',
        edit: { kind: 'removeLayer', layer: nav },
      });
      expect(removed.layout.combos).toHaveLength(1);
      const open = reducer(removed, { type: 'selectCombo', combo: 0 });
      const undone = reducer(open, { type: 'undo' });
      expect(undone.layout.combos).toHaveLength(2);
      expect(undone.combo).toBe(1);
    });

    it('never turns to another that is in its place', () => {
      const [first, second] = two.combos ?? [];
      const only = (combo: typeof first): Layout => ({ ...two, combos: [combo] });
      // The only combo is another before Cancel gave the saved one back.
      const saved = initialUndoState(only(first), compileLayout(only(first)));
      const removed = reducer(saved, { type: 'edit', edit: { kind: 'removeCombo', combo: 0 } });
      const added = reducer(removed, {
        type: 'edit',
        edit: { kind: 'addCombo', layer: 'base', keys: second.keys, binding: second.binding },
      });
      const cancelled = reducer(added, { type: 'discard' });
      const open = reducer(cancelled, { type: 'selectCombo', combo: 0 });
      expect(keysOpen(open)).toEqual(first.keys);
      const undone = reducer(open, { type: 'undo' });
      expect(undone.layout.combos?.[0].keys).toEqual(second.keys);
      expect(undone.combo).toBeNull();
    });

    it('tells apart two that a saved layout holds under one id', () => {
      const twins: Layout = {
        ...two,
        combos: (two.combos ?? []).map((c) => ({ ...c, id: 'twin' })),
      };
      const open = reducer(initialUndoState(twins, compileLayout(twins)), {
        type: 'selectCombo',
        combo: 0,
      });
      // Another set of keys gives the open one an id of its own.
      const changed = reducer(open, {
        type: 'edit',
        edit: { kind: 'updateCombo', combo: 0, keys: ['LBR', 'LBM'] },
      });
      expect(changed.layout.combos?.[0].id).not.toBe('twin');
      const undone = reducer(changed, { type: 'undo' });
      expect(undone.combo).toBe(0);
      expect(reducer(undone, { type: 'redo' }).combo).toBe(0);
    });

    it('never takes one of a layout replaced for the one in its place, their ids being places', () => {
      const [first, second] = (two.combos ?? []).map(({ id: _, ...c }) => c);
      const load = (state: UndoState, combo: typeof first) =>
        reducer(state, {
          type: 'edit',
          edit: { kind: 'replaceLayout', json: JSON.stringify({ ...two, combos: [combo] }) },
        });
      const replaced = load(load(start(), first), second);
      expect(replaced.layout.combos).toHaveLength(1);
      const open = reducer(replaced, { type: 'selectCombo', combo: 0 });
      expect(keysOpen(open)).toEqual(second.keys);
      const undone = reducer(open, { type: 'undo' });
      expect(undone.layout.combos?.[0].keys).toEqual(first.keys);
      expect(undone.combo).toBeNull();
    });

    it('never turns to another that was given its output, either way over a Cancel', () => {
      const [first, second] = two.combos ?? [];
      const only: Layout = { ...two, combos: [first] };
      const steps: EditAction[] = [
        { type: 'edit', edit: { kind: 'removeCombo', combo: 0 } },
        // From this layout puts the very output of one on another.
        {
          type: 'edit',
          edit: { kind: 'addCombo', layer: 'base', keys: second.keys, binding: first.binding },
        },
      ];
      const added = steps.reduce(reducer, initialUndoState(only, compileLayout(only)));
      const cancelled = reducer(added, { type: 'discard' });
      const open = reducer(cancelled, { type: 'selectCombo', combo: 0 });
      const undone = reducer(open, { type: 'undo' });
      expect(undone.layout.combos?.[0].binding).toBe(first.binding);
      expect(undone.combo).toBeNull();
      const other = reducer(undone, { type: 'selectCombo', combo: 0 });
      expect(reducer(other, { type: 'redo' }).combo).toBeNull();
    });

    it('never turns to another that took its keys, its id and its output, over a Cancel', () => {
      const [first, second] = (two.combos ?? []).map((c) => ({ ...c, id: 'lhr-lhm' }));
      const only: Layout = { ...two, combos: [{ ...first, keys: ['LHR', 'LHM'], timeoutMs: 30 }] };
      const steps: EditAction[] = [
        {
          type: 'edit',
          edit: { kind: 'addCombo', layer: 'base', keys: second.keys, binding: first.binding },
        },
        { type: 'edit', edit: { kind: 'removeCombo', combo: 0 } },
        { type: 'edit', edit: { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHM'] } },
        { type: 'discard' },
        { type: 'selectCombo', combo: 0 },
      ];
      const open = steps.reduce(reducer, initialUndoState(only, compileLayout(only)));
      const undone = reducer(open, { type: 'undo' });
      expect(undone.layout.combos?.[0]).toMatchObject({ id: 'lhr-lhm', keys: ['LHR', 'LHM'] });
      expect(undone.layout.combos?.[0].timeoutMs).not.toBe(30);
      expect(undone.combo).toBeNull();
    });

    it('stays on the same one over a Cancel that took its own changes back', () => {
      const changes: EditAction[] = [
        { type: 'edit', edit: { kind: 'updateCombo', combo: 1, keys: ['LBR', 'LBM'] } },
        {
          type: 'edit',
          edit: { kind: 'updateCombo', combo: 1, binding: { kind: 'kp', symbol: 'ç' } },
        },
      ];
      const changed = changes.reduce(reducer, twoCombos());
      const cancelled = reducer(changed, { type: 'discard' });
      const open = reducer(cancelled, { type: 'selectCombo', combo: 1 });
      const undone = reducer(open, { type: 'undo' });
      expect(undone.combo).toBe(1);
      expect(keysOpen(undone)).toEqual(['LBR', 'LBM']);
    });

    it('closes where the list come back to does not have it, and opens none again', () => {
      const open = reducer(twoCombos(), { type: 'selectCombo', combo: 1 });
      const removed = reducer(open, { type: 'edit', edit: { kind: 'removeCombo', combo: 1 } });
      const undone = reducer(removed, { type: 'undo' });
      expect(undone.combo).toBeNull();
      const reopened = reducer(undone, { type: 'selectCombo', combo: 1 });
      expect(reducer(reopened, { type: 'redo' }).combo).toBeNull();
    });
  });

  it('ends a combo pick, which names a combo by a place the list may no longer have', () => {
    const removed = reducer(start(), { type: 'edit', edit: { kind: 'removeCombo', combo: 0 } });
    const picking = reducer(removed, { type: 'comboPickStart', combo: 0 });
    const undone = reducer(picking, { type: 'undo' });
    expect(undone).toMatchObject({ comboPick: null, comboPickFor: null });
    const redone = reducer(reducer(undone, { type: 'comboPickStart', combo: 0 }), { type: 'redo' });
    expect(redone).toMatchObject({ comboPick: null, comboPickFor: null });
  });

  it('drops the redo stack once a new edit lands', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const undone = reducer(typed, { type: 'undo' });
    expect(undone.future).toHaveLength(1);
    const elsewhere = reducer(undone, bind('LHI', { kind: 'kp', symbol: 'ã' }));
    expect(elsewhere.future).toHaveLength(0);
  });

  it('calls the layout unsaved exactly when it differs from the one saved', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    expect(typed.dirty).toBe(true);

    // Saving is nothing to undo.
    const saved = reducer(typed, { type: 'saved', layout: typed.layout });
    expect(saved.dirty).toBe(false);
    expect(saved.layout).toBe(typed.layout);
    expect(saved.past).toHaveLength(typed.past.length);

    // Undoing past the save is a change the store does not have; redoing back to it is not.
    const undone = reducer(saved, { type: 'undo' });
    expect(undone.dirty).toBe(true);
    expect(reducer(undone, { type: 'redo' }).dirty).toBe(false);
  });

  it('keeps an edit made while a save was on its way unsaved', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const meanwhile = reducer(typed, bind('LHI', { kind: 'kp', symbol: 'ã' }));
    // The save that lands is of the layout before the second edit.
    const landed = reducer(meanwhile, { type: 'saved', layout: typed.layout });
    expect(landed.dirty).toBe(true);
    expect(reducer(landed, { type: 'undo' }).dirty).toBe(false);
  });

  it('discards the changes to the saved layout in one step that Undo takes back', () => {
    const typed = reducer(
      reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' })),
      bind('LHI', { kind: 'kp', symbol: 'ã' }),
    );
    expect(typed.dirty).toBe(true);

    const discarded = reducer(typed, { type: 'discard' });
    expect(discarded.layout).toBe(layout);
    expect(discarded.dirty).toBe(false);
    expect(discarded.compiled.layers).toHaveLength(compileLayout(layout).layers.length);
    // One step, whatever the number of edits: one Undo brings them all back, unsaved.
    expect(discarded.past).toHaveLength(typed.past.length + 1);
    const undone = reducer(discarded, { type: 'undo' });
    expect(undone.layout).toBe(typed.layout);
    expect(undone.dirty).toBe(true);
    expect(reducer(undone, { type: 'redo' }).dirty).toBe(false);
  });

  it('discards back to the last save, not to the layout as it was opened', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const saved = reducer(typed, { type: 'saved', layout: typed.layout });
    const more = reducer(saved, bind('LHI', { kind: 'kp', symbol: 'ã' }));
    const discarded = reducer(more, { type: 'discard' });
    expect(discarded.layout).toBe(typed.layout);
    expect(discarded.dirty).toBe(false);
  });

  it('has nothing to discard to when the layout is clean or its edits were unsaved from the start', () => {
    const clean = start();
    expect(reducer(clean, { type: 'discard' })).toBe(clean);
    // A draft brought back from the link: unsaved, and no saved layout to go back to.
    const draft = { ...reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' })), saved: null };
    expect(reducer(draft, { type: 'discard' })).toBe(draft);
  });

  it('keeps the keys selected that the saved layout still has when it discards', () => {
    const typed = reducer(
      reducer(start(), { type: 'keyClick', keyId: 'LHM' }),
      bind('LHM', { kind: 'kp', symbol: 'ç' }),
    );
    expect(typed.selected).toBe('LHM');
    const discarded = reducer(typed, { type: 'discard' });
    expect(discarded.selected).toBe('LHM');
    expect(discarded.lastEdit).toBeNull();
  });

  it('names the layout after its copy once saved, as one edit that Undo takes back as unsaved', () => {
    const before = start();
    const copy = { ...before.layout, name: 'Mine' };
    const saved = reducer(before, { type: 'savedAs', from: before.layout, layout: copy });
    expect(saved.layout.name).toBe('Mine');
    expect(saved.dirty).toBe(false);
    expect(saved.past).toHaveLength(before.past.length + 1);

    const undone = reducer(saved, { type: 'undo' });
    expect(undone.layout.name).toBe(before.layout.name);
    expect(undone.dirty).toBe(true);
    expect(reducer(undone, { type: 'redo' }).dirty).toBe(false);
  });

  it('keeps an edit made while a copy was being saved unsaved', () => {
    const before = start();
    const copy = { ...before.layout, name: 'Mine' };
    const meanwhile = reducer(before, bind('LHM', { kind: 'kp', symbol: 'ç' }));
    const saved = reducer(meanwhile, { type: 'savedAs', from: before.layout, layout: copy });
    expect(saved.layout.name).toBe('Mine');
    expect(saved.dirty).toBe(true);
    expect(JSON.stringify(saved.layout)).toContain('ç');
  });

  it('keeps a name typed while a copy was being saved, unsaved', () => {
    const before = start();
    const copy = { ...before.layout, name: 'Mine' };
    const typed = reducer(before, { type: 'edit', edit: { kind: 'setMeta', name: 'Newer' } });
    const saved = reducer(typed, { type: 'savedAs', from: before.layout, layout: copy });
    expect(saved.layout.name).toBe('Newer');
    expect(saved.dirty).toBe(true);
  });

  it('keeps the history bounded', () => {
    let state = start();
    for (let i = 0; i < 60; i++) {
      state = reducer(state, bind('LHM', { kind: 'kp', symbol: String(i) }));
    }
    expect(state.past).toHaveLength(50);
  });

  it('records nothing for an edit that is refused, and says why', () => {
    const before = start();
    const refused = reducer(before, bind('LHM', { kind: 'mo', layer: 'nowhere' }));
    expect(refused.layout).toBe(before.layout);
    expect(refused.past).toHaveLength(0);
    expect(refused.dirty).toBe(false);
    expect(refused.error).toMatch(/nowhere/);
    expect(refused.lastEdit).toMatchObject({ status: 'refused' });
  });

  it('forgets the last edit on undo, so nothing reads it as just made', () => {
    const typed = reducer(start(), bind('LHM', { kind: 'kp', symbol: 'ç' }));
    expect(typed.lastEdit).toMatchObject({ status: 'landed', edit: { kind: 'bind' } });
    expect(reducer(typed, { type: 'undo' }).lastEdit).toBeNull();
  });
});
