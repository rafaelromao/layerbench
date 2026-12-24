import { type CompiledLayout, compileLayout, type Layout } from '@layerbench/core';
import { type EditAction, type EditState, initialState, selectionOf } from './reducer.js';

/**
 * Undo, as a wrapper over the editor's reducer rather than a case in each of its actions: anything
 * that lands a new layout is undoable, and nothing else has to know that undo exists.
 *
 * Editing in place made this necessary rather than nice. Typing on a key, pressing Delete on one,
 * and dropping a copy over another all destroy what was there in a single gesture, with no dialog
 * in the way — which is the right feel only if the way back is one keystroke too.
 *
 * The history is the layout's. What is selected is the user's, and stays as it is: taking a move back
 * opens no editor the move had put away, and closes none opened since.
 */
export type UndoAction = EditAction | { type: 'undo' } | { type: 'redo' };

/** The layout, and the layer the board was on. The compiled form is rebuilt, never stored. */
type Snapshot = Pick<EditState, 'layout' | 'layer'>;

export interface UndoState extends EditState {
  past: Snapshot[];
  future: Snapshot[];
}

const LIMIT = 50;

export function initialUndoState(layout: Layout, compiled: CompiledLayout, layer = 0): UndoState {
  return { ...initialState(layout, compiled, layer), past: [], future: [] };
}

function snapshot(state: EditState): Snapshot {
  return { layout: state.layout, layer: state.layer };
}

/**
 * The place, in the list of `layout`, of the combo open now, or null where it has none or none is
 * open. A combo is named by its place, which taking back another's removal moves: it is found as the
 * very one, which an edit of another leaves alone, or by its place, where the list has the others in
 * theirs: the edit changed the open one, or, as a layer's new name does, wrote every combo afresh.
 */
function comboIn(state: EditState, layout: Layout): number | null {
  const place = state.combo;
  if (place === null) return null;
  const from = state.layout.combos ?? [];
  const to = layout.combos ?? [];
  const same = to.indexOf(from[place]);
  if (same !== -1) return same;
  const inPlace =
    to.length === from.length && to.every((c, i) => i === place || c.id === from[i].id);
  return inPlace ? place : null;
}

function restore(
  state: UndoState,
  snap: Snapshot,
  past: Snapshot[],
  future: Snapshot[],
): UndoState {
  let compiled: CompiledLayout;
  try {
    compiled = compileLayout(snap.layout);
  } catch {
    // A snapshot only exists because it compiled once; if that ever stops holding, stay put.
    return state;
  }
  const keys = selectionOf(state).filter((k) => compiled.keyIndex.has(k));
  return {
    ...state,
    layout: snap.layout,
    compiled,
    layer: Math.min(snap.layer, compiled.layers.length - 1),
    selected: keys[0] ?? null,
    also: keys.slice(1),
    combo: comboIn(state, snap.layout),
    swapFrom: null,
    // A character armed may be typed again in the layout come back to, and gone from the tray.
    placing: null,
    // A pick names a combo by its place, and the list may not be the one it was started on.
    comboPick: null,
    comboPickFor: null,
    focusRequest: null,
    error: null,
    lastEdit: null,
    // Undoing back to what was saved is nothing to lose; undoing past it is.
    dirty: snap.layout !== state.saved,
    past,
    future,
  };
}

export function undoable(
  reducer: (state: EditState, action: EditAction) => EditState,
): (state: UndoState, action: UndoAction) => UndoState {
  return (state, action) => {
    if (action.type === 'undo') {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return restore(state, previous, state.past.slice(0, -1), [snapshot(state), ...state.future]);
    }
    if (action.type === 'redo') {
      const next = state.future[0];
      if (!next) return state;
      return restore(
        state,
        next,
        [...state.past, snapshot(state)].slice(-LIMIT),
        state.future.slice(1),
      );
    }

    const next = reducer(state, action) as UndoState;
    if (next === state) return state;
    // Selecting a key or switching a panel is not something to undo.
    if (next.layout === state.layout) return { ...next, past: state.past, future: state.future };
    return { ...next, past: [...state.past, snapshot(state)].slice(-LIMIT), future: [] };
  };
}
