import { useEffect } from 'react';
import { create } from 'zustand';
import { type Params, type RawSearch, selectionSearch, withRules } from '../url/params.js';

/**
 * The analysis choices in force: the ones last made in a view that analyzes, and the rule set last
 * opened in Rules, so moving to another view keeps them. Only links read this. Each view still takes
 * what it shows from its own URL, so a link opens the same analysis wherever it is followed. It is
 * kept for the tab and not stored: a fresh visit starts from what its link says.
 */
interface SelectionState {
  /** As query keys, ready to put in a link; null until a choice has been made. */
  search: RawSearch | null;
  remember: (params: Params) => void;
  /** Put a rule set in force, with the other choices left as they are. */
  rememberRules: (preset: string) => void;
}

/** The same choices give the same keys in the same order, so this is enough to tell them apart. */
function sameChoices(a: RawSearch, b: RawSearch): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useSelection = create<SelectionState>()((set, get) => ({
  search: null,
  remember: (params) => {
    const next = selectionSearch(params);
    const current = get().search;
    if (current && sameChoices(current, next)) return;
    set({ search: next });
  },
  rememberRules: (preset) => {
    const current = get().search ?? {};
    const next = withRules(current, preset);
    if (sameChoices(current, next)) return;
    set({ search: next });
  },
}));

/** Keep the choices a view is showing as the ones in force, for the links to other views. */
export function useRememberSelection(params: Params): void {
  const remember = useSelection((s) => s.remember);
  useEffect(() => remember(params), [remember, params]);
}

/** Keep the rule set Rules is showing as the one in force: the Library ranks by it from then on. */
export function useRememberRules(preset: string): void {
  const rememberRules = useSelection((s) => s.rememberRules);
  useEffect(() => rememberRules(preset), [rememberRules, preset]);
}

/**
 * The choices in force, with what a link sets itself on top: "this corpus", "this rule set". A key
 * the link sets to undefined is left out, as a second corpus is by "analyze with this corpus".
 */
export function useCarried(): (own?: RawSearch) => RawSearch {
  const search = useSelection((s) => s.search);
  return (own = {}) => {
    const out: RawSearch = { ...(search ?? {}), ...own };
    for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
    return out;
  };
}
