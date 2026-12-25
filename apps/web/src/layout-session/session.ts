import {
  type CompiledLayout,
  compileLayout,
  type JsonObject,
  type Layout,
  messageOf,
  NameTakenError,
  type StorageAdapter,
  toCanonicalJson,
} from '@layerbench/core';
import { track } from '../analytics/client.js';
import { sourceRef } from '../community/ref.js';
import { customRef } from '../custom/ref.js';
import {
  idToStoreAt,
  reservedIds,
  retryingSaver,
  type SaveOptions,
  sameDocument,
  saveNewLayout,
} from '../custom/save-new.js';
import { forgetProposal } from '../proposals/proposals.js';
import { syncOf } from '../storage/syncing.js';
import { baseRefOf, isStoredRef, storedRef, variantId, variantRef } from '../variants/ref.js';
import { createVariant, moveVariants, saveVariant } from '../variants/variants.js';
import type { Drafts } from './drafts.js';
import { forgetLocalDraft, isLocalDraft, keepLocalDraft } from './local-draft.js';
import {
  carriedLayout,
  type LayoutSource,
  layoutSnapshot,
  openLayout,
  readCarried,
  same,
} from './open.js';

/** A selection that needs to land with its draft, rather than against the old layout. */
export interface DraftLayer {
  layer: number;
  count: number;
  current(): boolean;
  settled(layer: number): void;
}

/** Reports when the address takes this draft snapshot, with or without a paired selection. */
export interface DraftUpdate {
  selection?: DraftLayer;
  /** Resolve a later choice, or the address's selection, in this draft's layer order. */
  resolveLayer?(previousLayer: number): number | undefined;
  published(): void;
}

/**
 * The link, as the layout session reaches it: the router in the app (`RouterLink`), an in-memory
 * address in tests (`MemoryLink`). The session is the only writer of the layout in it (ADR 0002).
 * Both links implement every member, and `link-port.test.tsx` holds them to one contract.
 */
export interface LinkPort {
  /** The layout reference the link holds now. */
  current(): string;
  /** Changes when navigation supersedes a pending pick, even with the same layout reference. */
  revision(): number;
  /**
   * Put `ref` in the link in place of the one there. `edit` leaves the rest of the page as it is;
   * `open` is a layout picked, which starts on its first layer. `localRef`, when supplied, keeps
   * a compact saved-layout reference current while an oversized snapshot is local-only. What the
   * address becomes is `nextAnalyzeSearch`'s to say (`analyze-search.ts`).
   */
  write(
    ref: string,
    how: 'edit' | 'open',
    localRef?: string,
    tooLarge?: boolean,
    draft?: DraftUpdate,
    localDraft?: () => string,
  ): void;
  /** Keep an edit in this tab immediately, before its inline representation is prepared. */
  checkpoint(ref: string, draft?: DraftUpdate): void;
  /** Put the layout as saved back on `layer`, or refuse and leave the address unchanged. */
  restore(snapshot: { ref: string; tooLarge: boolean }, layer: number, localRef?: string): boolean;
  /** Refuse a layout pick before the session leaves the current opening. */
  canOpen(ref: string): boolean;
  /** Commit a resolved saved pick, or leave the current address unchanged. */
  openSaved(ref: string, snapshot: { ref: string; tooLarge: boolean }): boolean;
  /** Whether renaming can replace an address that still needs the old saved ID. */
  canRename(from: string, to: string, snapshot: { ref: string; tooLarge: boolean }): boolean;
  /** Put the renamed layout in place of its old `custom:` id, if the address names it. */
  commitRename(
    from: string,
    to: string,
    snapshot: { ref: string; tooLarge: boolean },
  ): Promise<boolean>;
  /** Hear external reference changes, such as Back, Forward, or a followed link. */
  subscribe(listener: (ref: string) => void): () => void;
}

/**
 * The link a session can be given: a whole `LinkPort`, or in a test a stub that reads, writes and
 * follows the link and has as much of the rest as the test needs. For a member a stub lacks, the
 * session does what it would with a link that has nothing to say there.
 */
export type SessionLink = Pick<LinkPort, 'current' | 'write' | 'subscribe'> & Partial<LinkPort>;

export type SessionState =
  | { status: 'opening'; opening: number }
  | {
      status: 'failed';
      opening: number;
      error: string;
      /** What is stored that would not open, as `storedId` below; null where that is not known. */
      storedId: string | null;
    }
  | {
      status: 'open';
      /** Which opening this is: a new one each time a layout is opened, even the same one again. */
      opening: number;
      /** The layout as opened. */
      layout: Layout;
      compiled: CompiledLayout;
      /**
       * A draft this tab made, opened from its own link, or a custom layout or variant carried whole
       * with changes not saved in it, from another tab or browser: its edits are still unsaved.
       */
      startsUnsaved: boolean;
      /**
       * What this is stored as, or will be saved over: a custom layout's id, or a variant's
       * `variant:<id>` (`storedRef` names either in a link); null for one never saved.
       */
      storedId: string | null;
      /** The version of what is stored that an edit here is of; null for one never saved. */
      version: string | null;
      /** For a variant, the layout it is a variant of, as a link names it; null for any other. */
      base: string | null;
      /** The bundled or community layout this is, or a draft of, while it is not saved here. */
      source: LayoutSource | null;
      /**
       * What opens the layout unsaved edits are of, as it is stored or as it came: the custom layout,
       * the variant, the bundled or community layout, or the link of any other. Null where the edits
       * were unsaved when they were opened and what they are of is not known.
       */
      editsOf: string | null;
      /** What a layout picker shows: the layout stored while nothing is unsaved, else the link. */
      pickedRef: string;
      saving: boolean;
    };

export type SaveResult =
  | { ok: true; id: string; leftBehind: boolean }
  | { ok: false; reason: 'conflict' | 'failed'; error: string }
  /** Another custom layout has the name: save again overwriting it, or under another name. */
  | { ok: false; reason: 'name-taken'; taken: { id: string; name: string }; error: string };

export type DuplicateResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'failed'; error: string }
  /** Another custom layout has the name: a duplicate never overwrites it, so it needs another. */
  | { ok: false; reason: 'name-taken'; taken: { id: string; name: string }; error: string };

/** The layout unsaved edits are of, read again: what Cancel gives back. */
export interface Original {
  layout: Layout;
  compiled: CompiledLayout;
  /** The link that carries it. */
  carried: { ref: string; tooLarge: boolean };
  /** The version read, which an edit of it is made on. */
  sha: string | null;
  base: string | null;
}

export type NewVariantResult = { ok: true; id: string } | { ok: false; error: string };

export interface LayoutSession {
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  /**
   * The layout in the editor now, and whether it is unsaved. Call it after every change to either,
   * the first render included. With nothing unsaved the link holds the layout's clean reference at
   * once; unsaved, a draft follows a moment after the last edit.
   */
  edited(layout: Layout, unsaved: boolean, draft?: DraftUpdate): void;
  /**
   * What the edits in hand are of (`editsOf`), read as it is now: for edits that were unsaved when
   * they were opened, which leave the editor with no layout to go back to. Null where it cannot be
   * read, or another layout is open by then.
   */
  original(): Promise<Original | null>;
  /**
   * Put the link of the layout with nothing unsaved in the address, on `layer`: with `original`,
   * that one's, which is from then on the layout edited here. False where the address cannot take it.
   */
  restoreClean(layout: Layout, layer: number, original?: Original): boolean;
  /**
   * Store the layout, under the id its name gives, in place of the one this is, if any. Saves run one
   * after another. Once it resolves, the editor marks the layout saved, and reports it so. Where
   * another custom layout has the name, nothing is saved and it says which, unless `overwrite` is
   * that one's id: the layout is then stored there, in place of it. A variant is saved over itself,
   * whatever its name: its id is not made from it, and no name of another's is refused.
   */
  save(layout: Layout, opts?: SaveOptions): Promise<SaveResult>;
  /**
   * Store `layout` as a new custom layout of its own, under the name it has, and open it in place of
   * this one: Analyze's Save as copy. Unlike `save`, which moves a layout it has stored to its new
   * name, this leaves whatever this layout is stored as where it is. Where another custom layout has
   * the name nothing is stored and it says which: a duplicate never overwrites.
   */
  duplicate(layout: Layout): Promise<DuplicateResult>;
  /**
   * Store `layout` as a new variant of this layout, or, where this is a variant, of its base, and
   * open it in place of this one, which is left as it was last saved. What is edited here before it
   * opens goes with it, unsaved. A layout stored nowhere can have none.
   */
  newVariant(layout: Layout): Promise<NewVariantResult>;
  /**
   * Look again for the custom layout or variant this layout was carried as. A link opened before
   * storage could answer (signed out, the account not read yet, a new browser) makes a layout of its
   * own of one whose id names one of those; once storage has it, this makes it that one, so Save
   * saves over it rather than asking for a copy's name. Resolves the id it is stored under, or null.
   */
  recognize(): Promise<string | null>;
  /** Open another layout, or the same one afresh: a layout picked. */
  open(ref: string): Promise<void>;
  /** Whether `opening` is still the layout currently open in this session. */
  isCurrentOpening(opening: number): boolean;
  /**
   * The link as it is about to be: a draft still waiting to be written is written now. Returns
   * null if this opening is left while the draft is being prepared.
   */
  link(opening?: number): Promise<string | null>;
  /** The current link and whether its snapshot exceeds the reader's inflated limit. */
  linkSnapshot(opening?: number): Promise<{ ref: string; tooLarge: boolean } | null>;
  /** Keep the current layout in this tab for navigation when it cannot fit in an address. */
  localSnapshot(opening: number): string | null;
  /** Retry a prepared draft after an in-place settings change made room in the address. */
  retryDraft(opening: number): Promise<void>;
  /** Write nothing more, and stop listening to the link. */
  dispose(): void;
}

export interface SessionPorts {
  /** Read at each use: storage changes when someone signs in, and the layout stays open. */
  storage: () => StorageAdapter;
  drafts: Drafts;
  link: SessionLink;
}

const LINK_DELAY_MS = 400;

/**
 * Store a layout. One not stored yet becomes a custom layout of its own, under a free id from its
 * name. One already stored keeps its id while that still matches its name, and moves to its new
 * name's once renamed; it never overwrites a custom layout whose name happens to slug the same. A
 * renamed layout takes its variants along, and its old copy goes only once the new one is safely
 * stored. Neither makes a second layout of a name another custom one has: that throws
 * `NameTakenError`, unless `overwrite` is the other's id, when the layout is stored there instead.
 */
async function store(
  storage: StorageAdapter,
  layout: Layout,
  storedId: string | null,
  /** Hears the id and document a layout not stored yet is saved as, before it is written. */
  onNew: (id: string, doc: JsonObject) => void,
  opts: SaveOptions,
  /** The version of this layout the editor opened it at, which this save is an edit of. */
  basedOn: string | null,
  checkRename: (from: string, to: string) => Promise<() => Promise<boolean>>,
): Promise<{ id: string; leftBehind: boolean; sha: string | null }> {
  if (storedId === null) {
    const { id, sha } = await saveNewLayout(
      storage,
      layout,
      `Save layout ${layout.name}`,
      onNew,
      opts,
    );
    return { id, leftBehind: false, sha };
  }
  const [entries, reserved] = await Promise.all([storage.list('layouts'), reservedIds(storage)]);
  const id = idToStoreAt(entries, layout.name, storedId, opts.overwrite, reserved);
  const canRetire = id === storedId ? null : await checkRename(storedId, id);
  const written = await storage.put('layouts', id, toCanonicalJson({ ...layout, id }), {
    message: `Save layout ${layout.name}`,
    // Its old copy, deleted below, may go by the name too: one only the browser has, beside the
    // gists' layout of the name.
    replacing: id === storedId ? [] : [storedId],
    // Only where it is saved over itself: written to another id, it is an edit of nothing there.
    ...(id === storedId && basedOn !== null && { basedOn }),
    // Chosen, when it is saved over another layout of the same name after asking.
    ...(opts.overwrite !== undefined && id === opts.overwrite && { overwriting: true }),
  });
  let leftBehind = false;
  if (id !== storedId) {
    // Its variants are of it by its new id at once, whatever becomes of the old copy, which stays
    // where one could not be moved, as it would be left the variant of nothing.
    const moved = await moveVariants(storage, customRef(storedId), customRef(id));
    // The old copy goes only once the new one is safely stored: signed in, a save that was only
    // kept here (the account could not be reached, or held something at that id or name to ask
    // about) leaves the old copy where it is, in the account and here, until the user has dealt with it.
    const unsent = syncOf(storage)?.unsentToAccount('layouts', id);
    if (unsent || !moved || (canRetire && !(await canRetire()))) {
      leftBehind = true;
    } else {
      try {
        await storage.delete('layouts', storedId, { message: `Rename layout to ${layout.name}` });
      } catch {
        leftBehind = true;
      }
    }
  }
  return { id, leftBehind, sha: written.sha };
}

/**
 * The layout session: the layout open in Analyze, from the moment it is opened until another is. It
 * opens the layout the link names, knows which custom layout or variant it is, keeps the link
 * holding the layout as it is — its clean reference, or a draft of its unsaved edits — and saves
 * it. The link reports external reference changes, which reopen that reference, including Back,
 * Forward, and followed links.
 */
export function createLayoutSession(
  ports: SessionPorts,
  opts: { linkDelayMs?: number } = {},
): LayoutSession {
  const { drafts, link } = ports;
  const delay = opts.linkDelayMs ?? LINK_DELAY_MS;
  const listeners = new Set<() => void>();
  let disposed = false;

  let state: SessionState = { status: 'opening', opening: 0 };
  /** What the link holds when nothing is unsaved. */
  let clean = { ref: '', tooLarge: false };
  let storedId: string | null = null;
  /** The version of what is stored the editor was opened at, or last saved: what an edit is made on. */
  let basedOn: string | null = null;
  let source: LayoutSource | null = null;
  let base: string | null = null;
  /** For a layout stored nowhere and of no source, the link of it with nothing unsaved. */
  let from: string | null = null;
  /** The layouts reported unsaved in this opening since it was opened, saved or given back. */
  let reported = new WeakSet<Layout>();
  /**
   * Once Cancel has given back a version of what is stored newer than the one the edits were made on:
   * those edits, which Undo brings back, with what is edited on them since, and the two versions, as
   * each is weighed against its own.
   */
  let older: { layouts: WeakSet<Layout>; basedOn: string | null; newer: string | null } | null =
    null;
  let opened: { layout: Layout; startsUnsaved: boolean } | null = null;
  let editor: { layout: Layout; unsaved: boolean; draft?: DraftUpdate } | null = null;
  let editorRevision = 0;
  /** Recent checkpoints in the current history entry; older entries remain available to Back. */
  let checkpoints: { ref: string; revision: number | undefined; edit: number }[] = [];
  let deferredPick: { current: () => boolean; publishDraft?: () => void } | null = null;
  /** A draft waiting to be written, and the promise of its snapshot once it is. */
  let pending: {
    revision: number;
    timer: ReturnType<typeof setTimeout> | null;
    snapshot: Promise<{ ref: string; tooLarge: boolean }> | null;
  } | null = null;
  let saves: Promise<unknown> = Promise.resolve();
  let saving = false;
  /**
   * What a first save wrote, until one has gone through: with gists to write to as well, a
   * save can fail after the browser has written the layout, and trying again must find that one
   * rather than make a second. Only a document that is exactly what was written counts as it.
   */
  let attempted: { id: string; doc: JsonObject } | null = null;

  const pickedRef = (): string =>
    !(editor?.unsaved ?? opened?.startsUnsaved) && storedId !== null
      ? storedRef(storedId)
      : link.current();

  const editsOf = (): string | null => {
    if (storedId !== null) return storedRef(storedId);
    return source ? sourceRef(source) : from;
  };

  const publish = () => {
    if (state.status === 'open') {
      const next = {
        ...state,
        storedId,
        version: basedOn,
        base,
        source,
        startsUnsaved: opened?.startsUnsaved ?? state.startsUnsaved,
        editsOf: editsOf(),
        pickedRef: pickedRef(),
        saving,
      };
      if (
        next.storedId !== state.storedId ||
        next.version !== state.version ||
        next.base !== state.base ||
        next.source !== state.source ||
        next.startsUnsaved !== state.startsUnsaved ||
        next.editsOf !== state.editsOf ||
        next.pickedRef !== state.pickedRef ||
        next.saving !== state.saving
      ) {
        state = next;
      }
    }
    for (const listener of listeners) listener();
  };

  const write = (
    ref: string,
    how: 'edit' | 'open' = 'edit',
    localRef?: string,
    tooLarge = false,
    draft?: DraftUpdate,
    localDraft?: () => string,
  ) => {
    if (disposed) return;
    if (link.current() === ref && how === 'edit' && !draft) return;
    if (localDraft) link.write(ref, how, localRef, tooLarge, draft, localDraft);
    else if (draft) link.write(ref, how, localRef, tooLarge, draft);
    else if (tooLarge) link.write(ref, how, localRef, true);
    else link.write(ref, how, localRef);
    publish();
  };

  /** Keep `layout`, as an edit of what is open, in this tab alone: the reference that opens it. */
  const keepHere = (layout: Layout, unsaved: boolean): string =>
    keepLocalDraft({
      layout,
      storedId,
      source,
      ...(base !== null && { base }),
      ...(basedOn && { sha: basedOn }),
      ...(unsaved && { unsaved: true as const }),
      ...(from !== null && { from }),
    });

  const cancelPending = () => {
    if (pending?.timer) clearTimeout(pending.timer);
    pending = null;
  };

  const publishDraftSnapshot = (
    { ref, tooLarge }: { ref: string; tooLarge: boolean },
    opening: number,
    revision: number,
  ) => {
    const publishDraft = () => {
      if (state.opening !== opening || editorRevision !== revision || disposed) return;
      const other = storedId === null && source === null ? from : null;
      drafts.remember(ref, storedId, source, basedOn, base, other);
      const current = editor;
      if (!current) return;
      const checkpoint = checkpoints.at(-1);
      const draft: DraftUpdate = {
        ...current.draft,
        published() {
          current.draft?.published();
          if (
            checkpoint?.edit !== revision ||
            link.current() !== ref ||
            link.revision?.() !== checkpoint.revision
          )
            return;
          for (const kept of checkpoints) {
            if (kept.revision === checkpoint.revision) forgetLocalDraft(kept.ref);
          }
          checkpoints = checkpoints.filter((kept) => kept.revision !== checkpoint.revision);
        },
      };
      write(ref, 'edit', undefined, tooLarge, draft, () => {
        const checkpoint = checkpoints.at(-1);
        if (checkpoint?.edit === revision) return checkpoint.ref;
        return keepHere(current.layout, true);
      });
    };
    if (state.opening === opening && editorRevision === revision && !disposed) {
      // A draft replacement must not invalidate a pick that is still reading its saved layout.
      if (deferredPick?.current()) deferredPick.publishDraft = publishDraft;
      else publishDraft();
    }
  };

  /**
   * Write the layout in the editor as a draft of the custom layout or variant it is an edit of. The
   * draft carries that one's id, and no other: opened in another tab or browser, a link with the id
   * of one is that one, and Save there saves over it. The editor's own may be an id a
   * first save or a rename has since changed, or a bundled or community layout's, which a custom
   * layout may have too, so a layout never saved here carries none.
   */
  const writeDraft = async (layout: Layout, opening: number, revision: number) => {
    const { id: _own, ...rest } = layout;
    const snapshot = await layoutSnapshot(storedId === null ? rest : { ...rest, id: storedId });
    publishDraftSnapshot(snapshot, opening, revision);
    return snapshot;
  };

  const start = async (
    ref: string,
    prepared?: {
      result: Awaited<ReturnType<typeof openLayout>>;
      carried: { ref: string; tooLarge: boolean };
    },
  ) => {
    cancelPending();
    const opening = state.opening + 1;
    state = { status: 'opening', opening };
    editor = null;
    editorRevision += 1;
    opened = null;
    reported = new WeakSet();
    older = null;
    publish();

    const origin = drafts.originOf(ref);
    const result = prepared?.result ?? (await openLayout(ref, ports.storage()));
    if (state.opening !== opening || disposed) return;
    if (!result.ok) {
      const variant = variantId(ref) === null ? null : ref;
      state = { status: 'failed', opening, error: result.error, storedId: variant };
      publish();
      return;
    }
    let compiled: CompiledLayout;
    try {
      compiled = compileLayout(result.layout);
    } catch (e) {
      state = { status: 'failed', opening, error: messageOf(e), storedId: result.storedId };
      publish();
      return;
    }
    // A draft this tab made, or one stored here carried whole with changes not saved in it.
    const draft = origin !== undefined;
    const startsUnsaved = draft || result.unsaved === true;
    storedId = draft ? origin : result.storedId;
    // What was read, or what a draft was made from: not what happens to be in storage by the time it is saved.
    basedOn = draft ? drafts.shaOf(ref) : (result.sha ?? null);
    source = draft ? drafts.sourceOf(ref) : result.source;
    base = result.base ?? (draft ? drafts.baseOf(ref) : null);
    attempted = null;
    // One stored here opened by its id gets the link that carries it whole, which opens anywhere.
    const carried =
      prepared?.carried ??
      (startsUnsaved
        ? { ref, tooLarge: false }
        : await carriedLayout(ref, { layout: result.layout, storedId }));
    if (state.opening !== opening || disposed) return;
    clean = carried;
    if (!startsUnsaved) from = carried.ref;
    else from = draft ? drafts.fromOf(ref) : (result.from ?? null);
    opened = { layout: result.layout, startsUnsaved };
    saving = false;
    state = {
      status: 'open',
      opening,
      layout: result.layout,
      compiled,
      startsUnsaved,
      storedId,
      version: basedOn,
      base,
      source,
      editsOf: editsOf(),
      pickedRef: '',
      saving,
    };
    track('layout_opened', {
      layoutType: source?.kind ?? 'custom',
      publicId: source?.kind === 'bundled' ? source.id : '',
    });
    if (!startsUnsaved && !prepared) write(clean.ref, 'edit', undefined, clean.tooLarge);
    state = { ...state, pickedRef: pickedRef() };
    publish();
  };

  const unsubscribe = link.subscribe((ref) => {
    if (disposed) return;
    void start(ref);
  });
  void start(link.current());

  /**
   * A layout picked: written to the link as one, and opened. `editsOf` gives what the editor has of
   * it that is not stored, if anything: it then opens with that, unsaved. Resolves whether it was
   * left unopened for an edit or a change of the address made meanwhile, and no other pick.
   */
  let pick = 0;
  const openRef = async (
    ref: string,
    editsOf: (stored: Layout) => Layout | null = () => null,
  ): Promise<boolean> => {
    const sequence = ++pick;
    if (link.openSaved && isStoredRef(ref)) {
      const opening = state.opening;
      const revision = link.revision?.();
      const edit = editorRevision;
      const current = () =>
        !disposed &&
        sequence === pick &&
        opening === state.opening &&
        edit === editorRevision &&
        revision === link.revision?.();
      const waiting = { current, publishDraft: deferredPick?.publishDraft };
      deferredPick = waiting;
      try {
        const result = await openLayout(ref, ports.storage());
        if (!current()) return sequence === pick;
        if (result.ok) {
          const edits = editsOf(result.layout);
          const carried = await (edits ? layoutSnapshot(edits) : carriedLayout(ref, result));
          if (!current()) return sequence === pick;
          if (!link.openSaved(ref, carried)) return false;
          if (edits) {
            // As a draft of it this tab made, opened from its link.
            drafts.remember(carried.ref, result.storedId, null, result.sha, result.base);
            await start(carried.ref, { result: { ...result, layout: edits }, carried });
            // Too long for the address, it is kept in this tab as any draft is: what is stored, which
            // the address names by now, does not have the edits.
            if (link.current() !== carried.ref) {
              write(carried.ref, 'edit', undefined, carried.tooLarge, undefined, () =>
                keepHere(edits, true),
              );
            }
          } else await start(ref, { result, carried });
          return false;
        }
      } finally {
        if (deferredPick === waiting) {
          deferredPick = null;
          if (current()) waiting.publishDraft?.();
        }
      }
    }
    if (link.canOpen?.(ref) === false) return false;
    write(ref, 'open');
    await start(ref);
    return false;
  };

  /**
   * Duplicates are stored by a saver of their own, which remembers the last one that failed: a save
   * can fail after the browser has written the layout, and trying again must take that one over
   * rather than make a second.
   */
  const duplicates = retryingSaver();

  /**
   * Make a layout stored apart from the one in hand, and open it by `refOf` its id, once every save
   * asked for before it is done. It is not opened over a layout the user has opened since, though
   * it is stored all the same.
   *
   * The one in hand can be edited until then, for seconds where storing waits on the account. Those
   * edits go with the ones stored: the layout made opens with them, unsaved, and the one it was made
   * from is left without any.
   */
  const apart = <R extends { ok: true; id: string } | { ok: false }>(
    make: () => Promise<R>,
    refOf: (id: string) => string,
  ): Promise<R> => {
    const asked = { opening: state.opening, layout: editor?.layout };
    /**
     * What was edited since this was asked for, as edits of the layout made, as it is stored. None
     * once nothing is unsaved: edits taken back here are no edits of that one.
     */
    const editsSince = (stored: Layout): Layout | null => {
      const now = editor?.layout;
      if (!now || !editor?.unsaved || !asked.layout || now === asked.layout) return null;
      const name = now.name === asked.layout.name ? stored.name : now.name;
      const edits = { ...now, id: stored.id, name };
      return same(edits, stored) ? null : edits;
    };
    const run = async (): Promise<R> => {
      const opening = state.opening;
      saving = true;
      publish();
      try {
        const made = await make();
        // An edit made while it is read back leaves it unopened: it is opened again, with that.
        let again = made.ok;
        while (made.ok && again && !disposed && state.opening === opening) {
          again = await openRef(refOf(made.id), opening === asked.opening ? editsSince : undefined);
        }
        return made;
      } finally {
        saving = false;
        publish();
      }
    };
    const result = saves.then(run, run);
    saves = result;
    return result;
  };

  /**
   * What is in hand is stored now by `id`, as `layout`, at `version`. Its link from now on carries
   * it whole, so it can still be sent. A moment ago that may have been the link of a draft of it,
   * which it no longer is.
   */
  const stored = async (id: string, layout: Layout, opening: number, version: string | null) => {
    const saved = await layoutSnapshot({ ...layout, id });
    if (state.opening !== opening) return;
    drafts.forget(saved.ref);
    clean = saved;
    storedId = id;
    // What was saved is what the next edit is an edit of.
    basedOn = version;
    reported = new WeakSet();
    older = null;
    // Saved here, it is a layout of one's own, whatever it was made from.
    source = null;
    // Saved with nothing unsaved, it is in the link at once; otherwise once the editor says the
    // layout saved is the one it has.
    if (editor && !editor.unsaved) write(clean.ref, 'edit', storedRef(id), clean.tooLarge);
  };

  const linkSnapshot: LayoutSession['linkSnapshot'] = async (expectedOpening = state.opening) => {
    for (;;) {
      if (disposed || state.status !== 'open' || state.opening !== expectedOpening) return null;
      const current = editor;
      const revision = editorRevision;
      if (isLocalDraft(clean.ref) && current) {
        const { id: _own, ...rest } = current.layout;
        const snapshot = await layoutSnapshot(storedId === null ? rest : { ...rest, id: storedId });
        if (disposed || state.opening !== expectedOpening || state.status !== 'open') return null;
        if (editorRevision === revision) return snapshot;
        continue;
      }
      if (!current?.unsaved || (opened?.startsUnsaved && current.layout === opened.layout)) {
        return clean.ref ? clean : { ref: link.current(), tooLarge: false };
      }

      let request = pending?.revision === revision ? pending : null;
      if (!request) {
        request = { revision, timer: null, snapshot: null };
        pending = request;
      }
      if (request.timer !== null) {
        clearTimeout(request.timer);
        request.timer = null;
      }
      request.snapshot ??= writeDraft(current.layout, expectedOpening, revision);
      const snapshot = await request.snapshot;
      if (disposed || state.opening !== expectedOpening || state.status !== 'open') return null;
      if (editorRevision === revision) return snapshot;
    }
  };

  return {
    getState: () => state,

    localSnapshot(opening) {
      if (disposed || state.status !== 'open' || state.opening !== opening) return null;
      const checkpoint = checkpoints.at(-1);
      if (checkpoint?.edit === editorRevision && link.current() === checkpoint.ref)
        return checkpoint.ref;
      if (isLocalDraft(link.current()) && opened?.startsUnsaved && editor?.layout === opened.layout)
        return link.current();
      return keepHere(
        editor?.layout ?? state.layout,
        editor?.unsaved ?? opened?.startsUnsaved ?? false,
      );
    },

    async original() {
      const { opening } = state;
      const ref = editsOf();
      if (disposed || state.status !== 'open' || ref === null) return null;
      const read = await openLayout(ref, ports.storage());
      if (!read.ok) return null;
      let compiled: CompiledLayout;
      try {
        compiled = compileLayout(read.layout);
      } catch {
        return null;
      }
      const carried = await carriedLayout(ref, read);
      if (disposed || state.opening !== opening) return null;
      const { layout, sha = null, base: of = null } = read;
      return { layout, compiled, carried, sha, base: of };
    },

    restoreClean(layout, layer, original) {
      if (disposed || state.status !== 'open') return false;
      const localRef = storedId === null ? undefined : storedRef(storedId);
      if (link.restore && !link.restore(original?.carried ?? clean, layer, localRef)) return false;
      if (original) {
        clean = original.carried;
        base = original.base;
        if (original.sha !== basedOn) {
          older = { layouts: reported, basedOn, newer: original.sha };
          reported = new WeakSet();
        }
        // As if it had been opened with nothing unsaved: the draft it was is now an edit of it.
        opened = { layout, startsUnsaved: false };
        state = { ...state, layout, compiled: original.compiled };
      }
      if (older) basedOn = older.newer;
      if (!link.restore) return true;
      editor = { layout, unsaved: false };
      ++editorRevision;
      cancelPending();
      publish();
      return true;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    edited(layout, unsaved, draft) {
      if (state.status !== 'open' || disposed) return;
      if (
        editor &&
        editor.layout === layout &&
        editor.unsaved === unsaved &&
        editor.draft?.selection?.layer === draft?.selection?.layer
      )
        return;
      // An edit made on what Undo brought back is as old as that.
      if (unsaved && older && editor && older.layouts.has(editor.layout)) older.layouts.add(layout);
      editor = { layout, unsaved, draft };
      if (older) basedOn = unsaved && older.layouts.has(layout) ? older.basedOn : older.newer;
      if (unsaved) reported.add(layout);
      const revision = ++editorRevision;
      cancelPending();
      if (!unsaved) {
        write(
          clean.ref,
          'edit',
          storedId === null ? undefined : storedRef(storedId),
          clean.tooLarge,
        );
      } else if (draft?.selection || !(opened?.startsUnsaved && layout === opened.layout)) {
        if (link.checkpoint) {
          const navigation = link.revision?.();
          const local = keepHere(layout, true);
          link.checkpoint(local, draft);
          if (link.current() === local) {
            checkpoints.push({ ref: local, revision: navigation, edit: revision });
            const current = checkpoints.filter((checkpoint) => checkpoint.revision === navigation);
            if (current.length > 2) {
              const oldest = current[0];
              forgetLocalDraft(oldest.ref);
              checkpoints = checkpoints.filter((checkpoint) => checkpoint !== oldest);
            }
          } else {
            forgetLocalDraft(local);
          }
        }
        // A draft opened from its own link is in the link already.
        const opening = state.opening;
        const request: NonNullable<typeof pending> = {
          revision,
          timer: null,
          snapshot: null,
        };
        request.timer = setTimeout(() => {
          if (pending !== request) return;
          request.timer = null;
          request.snapshot = writeDraft(layout, opening, revision);
        }, delay);
        pending = request;
      }
      publish();
    },

    save(layout, opts = {}) {
      const run = async (): Promise<SaveResult> => {
        if (state.status !== 'open') return { ok: false, reason: 'failed', error: 'nothing open' };
        const opening = state.opening;
        saving = true;
        publish();
        try {
          const variant = storedId === null ? null : variantId(storedId);
          if (variant !== null) {
            const written = await saveVariant(ports.storage(), variant, layout, {
              base,
              version: basedOn,
            });
            if (state.opening === opening) base = written.base;
            await stored(variantRef(variant), layout, opening, written.version);
            return { ok: true, id: variantRef(variant), leftBehind: false };
          }
          let from = storedId;
          // A failed first save's copy is this layout's, even when another is overwritten now: it
          // is then the old copy of a rename, and goes.
          if (from === null && attempted !== null) {
            const there = await ports
              .storage()
              .get('layouts', attempted.id)
              .catch(() => null);
            if (there && sameDocument(there.doc, attempted.doc)) from = attempted.id;
          }
          // Only this opening's own attempt is kept: a save of a layout since left may land late.
          const { id, leftBehind, sha } = await store(
            ports.storage(),
            layout,
            from,
            (taken, doc) => {
              if (state.opening === opening) attempted = { id: taken, doc };
            },
            opts,
            basedOn,
            async (fromId, toId) => {
              if (!link.canRename) return async () => true;
              const saved = await layoutSnapshot({ ...layout, id: toId });
              const from = customRef(fromId);
              const to = customRef(toId);
              const fits = () => link.canRename?.(from, to, saved) !== false;
              if (!fits()) {
                throw new Error(
                  'The renamed layout would make the analysis URL too long. Use a shorter name, then retry.',
                );
              }
              const revision = link.revision?.();
              return async () => {
                if (disposed || state.opening !== opening || revision !== link.revision?.())
                  return false;
                if (!link.commitRename) return fits();
                return link.commitRename(from, to, saved);
              };
            },
          );
          if (state.opening === opening) attempted = null;
          await stored(id, layout, opening, sha);
          return { ok: true, id, leftBehind };
        } catch (e) {
          if (e instanceof NameTakenError) {
            return { ok: false, reason: 'name-taken', taken: e.taken, error: e.message };
          }
          const conflict = e instanceof Error && e.name === 'StorageConflictError';
          return {
            ok: false,
            reason: conflict ? 'conflict' : 'failed',
            error: messageOf(e),
          };
        } finally {
          saving = false;
          publish();
        }
      };
      const result = saves.then(run, run);
      saves = result;
      return result;
    },

    duplicate: (layout) =>
      apart(async (): Promise<DuplicateResult> => {
        let id: string;
        try {
          ({ id } = await duplicates(ports.storage(), layout, `Duplicate layout ${layout.name}`));
        } catch (e) {
          if (e instanceof NameTakenError) {
            return { ok: false, reason: 'name-taken', taken: e.taken, error: e.message };
          }
          return { ok: false, reason: 'failed', error: messageOf(e) };
        }
        // A layout made here is no proposal's copy, whatever a layout since gone left under its id.
        // Best effort: the duplicate is stored, and a proposal that cannot be read is no reason
        // to call that a failure.
        await forgetProposal(ports.storage(), id).catch(() => false);
        return { ok: true, id };
      }, customRef),

    newVariant: (layout) =>
      apart(async (): Promise<NewVariantResult> => {
        const of = baseRefOf({ base, storedId, source });
        if (of === null) return { ok: false, error: 'this layout is not saved here' };
        try {
          const beside = storedId === null ? null : variantId(storedId);
          const id = await createVariant(ports.storage(), layout, { base: of, beside });
          return { ok: true, id };
        } catch (e) {
          return { ok: false, error: messageOf(e) };
        }
      }, variantRef),

    recognize() {
      // The answer is of the layout open now: one that opens while this waits its turn behind a
      // save, or while it reads, is not the one it was asked about.
      const opening = state.opening;
      const run = async (): Promise<string | null> => {
        if (state.opening !== opening || disposed) return null;
        if (storedId !== null) return storedId;
        // A bundled or community layout is not the user's to save over, whatever id a custom one has.
        if (source !== null) return null;
        // A first save that failed is tried again as it was: its copy may be in the browser already.
        if (attempted !== null) return null;
        const from = opened;
        if (!from) return null;
        const carried = await readCarried(from.layout, ports.storage());
        if (!carried || state.opening !== opening || disposed) return null;
        storedId = carried.storedId;
        base = carried.base ?? null;
        basedOn = carried.sha ?? null;
        // As on opening, what differs from what is stored is it with changes not saved in it.
        // Two things stay as they are, as the editor reads them once, when it mounts: its unsaved
        // mark does not appear for a layout found later, and `pickedRef` becomes the custom layout's
        // own once the editor has said nothing is unsaved.
        if (carried.unsaved) opened = { ...from, startsUnsaved: true };
        publish();
        return storedId;
      };
      const result = saves.then(run, run);
      saves = result;
      return result;
    },

    async open(ref) {
      await openRef(ref);
    },

    isCurrentOpening(opening) {
      return !disposed && state.status === 'open' && state.opening === opening;
    },

    linkSnapshot,
    async retryDraft(opening) {
      const request = pending;
      if (state.opening !== opening || !request?.snapshot) return;
      const navigation = link.revision?.();
      const snapshot = await request.snapshot;
      if (pending !== request || navigation !== link.revision?.()) return;
      // Encoding the snapshot does not imply that the address had room for it.
      if (!snapshot.tooLarge && link.current() !== snapshot.ref)
        publishDraftSnapshot(snapshot, opening, request.revision);
    },

    async link(opening) {
      return (await linkSnapshot(opening))?.ref ?? null;
    },

    dispose() {
      disposed = true;
      cancelPending();
      unsubscribe();
    },
  };
}
