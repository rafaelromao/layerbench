import { useRouter } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isLocalDraft } from '../layout-session/local-draft.js';
import type { RawSearch } from '../url/params.js';
import { useCarried } from './selection.js';

/** A layout left in Analyze with edits not saved: what opens it again, and what it is called. */
export interface UnsavedDraft {
  /** The draft's reference, as the layout session wrote it in Analyze's address. */
  layoutRef: string;
  /** The layer on show, an index into the draft's own layers. */
  layer: number;
  name: string;
}

interface DraftState {
  draft: UnsavedDraft | null;
  /**
   * Which visit to Analyze the draft is of. Another visit, to another layout with nothing unsaved,
   * leaves it alone. Null after a reload, until Analyze opens it again.
   */
  owner: object | null;
  keep: (owner: object, draft: UnsavedDraft) => void;
  forget: (owner: object) => void;
}

/** This tab's storage, where one that is full or blocked leaves the draft known until a reload. */
const tabStorage = createJSONStorage<Pick<DraftState, 'draft'>>(() => ({
  getItem: (name) => {
    try {
      return sessionStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      sessionStorage.setItem(name, value);
    } catch {
      // Kept in memory only.
    }
  },
  removeItem: (name) => {
    try {
      sessionStorage.removeItem(name);
    } catch {
      // Nothing was stored to remove.
    }
  },
}));

/**
 * The last layout edited in Analyze and not saved, so the links into Analyze from the other views
 * lead back to it rather than to the layout a visit opens. It names the draft and holds none of
 * it: the draft is in its reference. It is this tab's, as the draft is, and outlives a reload unless
 * the draft is kept in memory alone (`local-draft.ts`), which does not either.
 */
export const useDraft = create<DraftState>()(
  persist(
    (set, get) => ({
      draft: null,
      owner: null,
      keep: (owner, draft) => {
        const { draft: had, owner: of } = get();
        const same =
          of === owner &&
          had?.layoutRef === draft.layoutRef &&
          had.layer === draft.layer &&
          had.name === draft.name;
        if (!same) set({ owner, draft });
      },
      forget: (owner) => {
        if (get().owner === owner) set({ owner: null, draft: null });
      },
    }),
    {
      name: 'layerbench:unsaved-draft',
      storage: tabStorage,
      partialize: ({ draft }) => ({
        draft: draft && !isLocalDraft(draft.layoutRef) ? draft : null,
      }),
    },
  ),
);

/**
 * Keeps the draft for one visit to Analyze, whose layout is `opening`. Another opened in its place,
 * by the picker, a copy or a variant, has its edits or was chosen over them, so the draft goes;
 * leaving Analyze keeps it. The editor calls what this returns with its draft while it has one, and
 * with null once nothing is unsaved: in an effect, which runs after this one's, as the next layout
 * may open unsaved in the very render that puts the last away.
 *
 * On the way out the view is still drawn once the address is the next view's, which names no layout:
 * the session opens the default one, and the editor reads that address. Neither is of the draft, so
 * once the address has left Analyze nothing here moves it.
 */
export function useKeepDraft(opening: number): (draft: UnsavedDraft | null) => void {
  const router = useRouter();
  const owner = useRef({}).current;
  const change = useCallback(
    (draft: UnsavedDraft | null) => {
      if (!/^\/analyze\/?$/.test(router.state.location.pathname)) return;
      const { keep, forget } = useDraft.getState();
      if (draft) keep(owner, draft);
      else forget(owner);
    },
    [owner, router],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: another opening is the trigger, not an input.
  useLayoutEffect(() => change(null), [change, opening]);
  return change;
}

/**
 * What a link into Analyze carries, from a view that picks no layout: the choices in force, with
 * what the link sets on top (`useCarried`), and the draft left there, if any.
 */
export function useToAnalyze(): (own?: RawSearch) => RawSearch {
  const carried = useCarried();
  const draft = useDraft((s) => s.draft);
  return (own) => ({
    ...carried(own),
    ...(draft && {
      layout: draft.layoutRef,
      ...(draft.layer > 0 && { layer: String(draft.layer) }),
    }),
  });
}
