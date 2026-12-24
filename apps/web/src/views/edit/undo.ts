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

/** A snapshot, and what lies between it and the one next to it on the way to the layout in hand. */
interface Step extends Snapshot {
  /**
   * Whether one whole layout took the place of another there, by Cancel or a layout loaded, which
   * may list other combos in any order. Every other step is one edit.
   */
  whole: boolean;
}

const replacesWhole = (action: EditAction): boolean =>
  action.type === 'discard' || (action.type === 'edit' && action.edit.kind === 'replaceLayout');

export interface UndoState extends EditState {
  past: Step[];
  future: Step[];
  /**
   * How many times Undo or Redo has put a layout back. A selection that changes along with a new
   * count is the history's doing, a key the layout come back to does not have giving way to the next
   * of those selected, and not a key the user has just picked.
   */
  restores: number;
}

const LIMIT = 50;

export function initialUndoState(layout: Layout, compiled: CompiledLayout, layer = 0): UndoState {
  return { ...initialState(layout, compiled, layer), past: [], future: [], restores: 0 };
}

function snapshot(state: EditState): Snapshot {
  return { layout: state.layout, layer: state.layer };
}

/**
 * The place, in the list `step` comes back to, of the combo open now, or null where it has none, or
 * none that is surely it. Combos are named by their place, and an id may be another's too, or the
 * place over again, so what tells them apart is what the step did. The very combo is the one, always:
 * an edit of another leaves it alone. Else one edit leaves each in its place, unless a layer's
 * removal dropped some, and wrote the others afresh with their ids and keys. Over a whole layout,
 * the one is what the open one was changed from or to: a change of a combo keeps its list of layers,
 * or, when it is of the layers, all the rest.
 */
function comboIn(state: EditState, step: Step): number | null {
  const from = state.layout.combos ?? [];
  const to = step.layout.combos ?? [];
  const place = state.combo;
  const open = place === null ? undefined : from[place];
  if (!open) return null;
  const same = to.indexOf(open);
  if (same !== -1) return same;
  if (!step.whole && to.length === from.length) return place;
  const named = (c: typeof open) => c.id === open.id && c.keys.join() === open.keys.join();
  const alike = (c: typeof open) =>
    step.whole
      ? (c.layers !== undefined && c.layers === open.layers) ||
        (named(c) && c.binding === open.binding)
      : named(c);
  const found = to.filter((c) => alike(c) && !from.includes(c));
  return found.length === 1 && from.filter(alike).length === 1 ? to.indexOf(found[0]) : null;
}

function restore(state: UndoState, snap: Step, past: Step[], future: Step[]): UndoState {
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
    combo: comboIn(state, snap),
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
    restores: state.restores + 1,
  };
}

export function undoable(
  reducer: (state: EditState, action: EditAction) => EditState,
): (state: UndoState, action: UndoAction) => UndoState {
  return (state, action) => {
    if (action.type === 'undo') {
      const previous = state.past.at(-1);
      if (!previous) return state;
      const { whole } = previous;
      return restore(state, previous, state.past.slice(0, -1), [
        { ...snapshot(state), whole },
        ...state.future,
      ]);
    }
    if (action.type === 'redo') {
      const next = state.future[0];
      if (!next) return state;
      return restore(
        state,
        next,
        [...state.past, { ...snapshot(state), whole: next.whole }].slice(-LIMIT),
        state.future.slice(1),
      );
    }

    const next = reducer(state, action) as UndoState;
    if (next === state) return state;
    // Selecting a key or switching a panel is not something to undo.
    if (next.layout === state.layout) return { ...next, past: state.past, future: state.future };
    const step = { ...snapshot(state), whole: replacesWhole(action) };
    return { ...next, past: [...state.past, step].slice(-LIMIT), future: [] };
  };
}
