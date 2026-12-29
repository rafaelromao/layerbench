import { useEffect } from 'react';
import { create } from 'zustand';
import {
  type Params,
  type RawSearch,
  selectionSearch,
  withCorpus,
  withRules,
} from '../url/params.js';

/**
 * The analysis choices in force: the ones last made in a view that analyzes, and the rule set and
 * the text last opened in Rules and Corpus, so moving to another view keeps them. Only links read
 * this. Each view still takes what it shows from its own URL, so a link opens the same analysis
 * wherever it is followed. It is kept for the tab and not stored: a fresh visit starts from what its
 * link says.
 */
interface SelectionState {
  /** As query keys, ready to put in a link; null until a choice has been made. */
  search: RawSearch | null;
  remember: (params: Params) => void;
  /** Put a rule set in force, with the other choices left as they are. */
  rememberRules: (preset: string) => void;
  /** Put a text in force, alone, with the other choices left as they are. */
  rememberCorpus: (corpus: string) => void;
}

/** The same choices give the same keys in the same order, so this is enough to tell them apart. */
function sameChoices(a: RawSearch, b: RawSearch): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useSelection = create<SelectionState>()((set, get) => {
  const change = (next: (current: RawSearch) => RawSearch) => {
    const current = get().search ?? {};
    const changed = next(current);
    if (!sameChoices(current, changed)) set({ search: changed });
  };
  return {
    search: null,
    remember: (params) => change(() => selectionSearch(params)),
    rememberRules: (preset) => change((current) => withRules(current, preset)),
    rememberCorpus: (corpus) => change((current) => withCorpus(current, corpus)),
  };
});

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
 * Keep the text Corpus was opened on as the one in force: the Library ranks on it from then on. With
 * none named, the page shows one nobody chose, and the text in force stays as it is.
 */
export function useRememberCorpus(corpus: string | undefined): void {
  const rememberCorpus = useSelection((s) => s.rememberCorpus);
  useEffect(() => {
    if (corpus !== undefined) rememberCorpus(corpus);
  }, [rememberCorpus, corpus]);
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
