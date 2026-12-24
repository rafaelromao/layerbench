import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useDocumentsChanged } from '../state/documents-changed.js';
import { useStorage } from '../storage/use-storage.js';
import { storedKey, storedRef } from '../variants/ref.js';
import { tabDrafts } from './drafts.js';
import { useRouterLink } from './router-link.js';
import { createLayoutSession, type LayoutSession, type SessionState } from './session.js';

/**
 * Whether a layout replaced in storage under an editor is to be opened again in it: only one with
 * nothing unsaved, which is the custom layout's, or the variant's, own link. Opened over unsaved edits it would drop
 * them; left, they are weighed against the version they were made on when they are saved.
 */
export function reopenAfterReplace(state: SessionState, changed: readonly string[]): boolean {
  return (
    state.status === 'open' &&
    state.storedId !== null &&
    changed.includes(storedKey(state.storedId)) &&
    state.pickedRef === storedRef(state.storedId)
  );
}

export type LayoutSessionView = SessionState &
  Pick<
    LayoutSession,
    | 'edited'
    | 'original'
    | 'restoreClean'
    | 'save'
    | 'duplicate'
    | 'newVariant'
    | 'recognize'
    | 'open'
    | 'isCurrentOpening'
    | 'link'
    | 'linkSnapshot'
    | 'localSnapshot'
    | 'retryDraft'
  >;

/** The layout session once its layout is open, as the editor has it. */
export type OpenSession = Extract<LayoutSessionView, { status: 'open' }>;

const OPENING: SessionState = { status: 'opening', opening: 0 };
const nothing = () => () => {};

/**
 * The layout session of the view on `/analyze`: the layout the link names, opened, with what the
 * session says of it and what can be done with it. Signing in swaps the storage under it without
 * opening the layout again; one that would not open, though, is tried again, as the storage signed
 * in to may have it.
 */
export function useLayoutSession(): LayoutSessionView {
  const link = useRouterLink();
  const storage = useStorage();
  const storageNow = useRef(storage);
  storageNow.current = storage;
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<LayoutSession | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for a new session
  useEffect(() => {
    const s = createLayoutSession({ storage: () => storageNow.current, drafts: tabDrafts(), link });
    setSession(s);
    return () => s.dispose();
  }, [link, attempt]);

  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new storage asks for this
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!session) return;
    if (session.getState().status !== 'open') setAttempt((n) => n + 1);
    // Open as a layout of its own, it may be a custom layout of the user's that the storage signed
    // in to has: Save should save over it, not ask for a copy's name.
    else void session.recognize();
  }, [storage]);

  // A layout replaced in storage under the editor (the user chose the account's version of it) is
  // opened again, so the next Save is not of the copy that was replaced.
  const replaced = useDocumentsChanged((s) => s.tick);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a document replaced asks for this
  useEffect(() => {
    if (!session) return;
    const now = session.getState();
    const { changed } = useDocumentsChanged.getState();
    if (reopenAfterReplace(now, changed) && now.status === 'open' && now.storedId) {
      void session.open(storedRef(now.storedId));
    }
  }, [replaced]);

  const state = useSyncExternalStore(
    session?.subscribe ?? nothing,
    session?.getState ?? (() => OPENING),
  );
  return useMemo(
    () =>
      session
        ? {
            ...state,
            edited: session.edited,
            original: session.original,
            restoreClean: session.restoreClean,
            save: session.save,
            duplicate: session.duplicate,
            newVariant: session.newVariant,
            recognize: session.recognize,
            open: session.open,
            isCurrentOpening: session.isCurrentOpening,
            link: session.link,
            linkSnapshot: session.linkSnapshot,
            localSnapshot: session.localSnapshot,
            retryDraft: session.retryDraft,
          }
        : {
            ...OPENING,
            edited: () => {},
            original: async () => null,
            restoreClean: () => false,
            save: async () => ({ ok: false, reason: 'failed', error: 'nothing open' }) as const,
            duplicate: async () =>
              ({ ok: false, reason: 'failed', error: 'nothing open' }) as const,
            newVariant: async () => ({ ok: false, error: 'nothing open' }) as const,
            recognize: async () => null,
            open: async () => {},
            isCurrentOpening: () => false,
            link: async () => link.current(),
            linkSnapshot: async () => null,
            localSnapshot: () => null,
            retryDraft: async () => {},
          },
    [session, state, link],
  );
}
