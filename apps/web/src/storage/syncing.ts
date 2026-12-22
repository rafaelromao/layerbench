import type { Collection, JsonObject, StorageAdapter } from '@layerbench/core';
import type { Missing } from './unsynced.js';

/**
 * A document changed here since the gists last held it, and in the gists since, or deleted from them
 * since: neither version is written over the other, nor this browser's deleted or sent back, until
 * the user says which to keep.
 */
export interface Conflict {
  collection: Collection;
  id: string;
  /** The document's name as it is saved here, which is the one shown. */
  name: string;
  /** This browser's version, and when it was saved. */
  mine: { doc: JsonObject; updatedAt: string };
  /**
   * The gists' version, when it was saved, and its version for writing over it; null where the gists
   * deleted the document since, as `deleted` says.
   */
  theirs: { name: string; doc: JsonObject; updatedAt: string; sha: string } | null;
  /** Where the gists deleted it: when, as they recorded it. */
  deleted?: { at: string };
}

/** A document deleted from this browser because it was deleted from the gists, by another browser. */
export interface Removed {
  collection: Collection;
  id: string;
  name: string;
}

/** A document that could not be sent, and why. */
export interface Failure {
  collection: Collection;
  id: string;
  name: string;
  error: string;
}

/**
 * What copying up did: the documents sent to the gists, those that are the same in both, the
 * documents that differ and are not known to be an edit of the version the gists hold, which are
 * left as they are for the user to settle, the layouts left here because the gists have another of
 * the same name, the documents that could not be sent, each with why, and this browser's copies of
 * documents deleted from the gists, which went from here too.
 */
export interface CopiedUp {
  copied: number;
  current: number;
  conflicts: Conflict[];
  taken: number;
  failed: Failure[];
  removed: Removed[];
}

/** What looking at every document this browser holds, against the gists', found. */
export interface Audited {
  /** The same in both. */
  equal: number;
  /** Not edited here, the gists' version having moved on: this browser's copy was brought up to it. */
  adopted: number;
  /** Differing, and not known to be an older copy: marked, for sending to weigh. */
  marked: number;
  /** In this browser and not in the gists, as `missing` lists them. */
  lacking: number;
  /** Those documents, by name. */
  missing: Missing[];
}

/**
 * What a storage that keeps documents in this browser and sends them to the account (the gists)
 * does besides storing them: what the app asks of it to send, follow, look at and settle, and no
 * more. `CompositeStorage` is the one storage that does it; a test's fake can stand in.
 */
export interface Syncing {
  /** Whether there are gists to send to, rather than the browser store alone. Read when asked. */
  readonly reachesRemote: boolean;
  /** Whether the last listing of a collection was the whole of it, not the browser's copy alone. */
  listedWhole(collection: Collection): boolean;
  /** Whether a document is kept here and not in the account: signed in, with its save not sent. */
  unsentToAccount(collection: Collection, id: string): boolean;
  /** Which of these documents (`collection/id`) this browser still holds, the gists not asked. */
  holds(keys: readonly string[]): Promise<Set<string>>;
  /** Send one document of this browser to the gists; 'absent' where this browser has it no more. */
  copyOne(collection: Collection, id: string): Promise<CopiedUp | 'absent'>;
  /**
   * Delete a document from this browser alone, with `alongside` (other collections' documents under
   * the same id); the documents gone as `collection/id`, or null when it was saved since.
   */
  deleteHere(
    collection: Collection,
    id: string,
    alongside?: readonly Collection[],
  ): Promise<string[] | null>;
  /** Look at every document this browser holds, not marked, against the gists'. */
  audit(opts?: { signal?: AbortSignal }): Promise<Audited>;
  /** Send the gists what was edited here; with `everything`, the documents never marked too. */
  copyUp(opts?: { everything?: boolean; signal?: AbortSignal }): Promise<CopiedUp>;
  /** Delete from here what the gists record as deleted, by another browser, since. */
  followDeletions(opts?: { signal?: AbortSignal }): Promise<Removed[]>;
  /** Settle a conflict by keeping this browser's version. */
  keepMine(conflict: Conflict): Promise<'kept' | 'changed' | 'edited'>;
  /** Settle a conflict by keeping the gists' version. */
  keepTheirs(conflict: Conflict): Promise<'kept' | 'changed' | 'edited' | 'gone'>;
}

/**
 * The key under which a storage says it syncs, giving its `Syncing`. No store of one place alone
 * has it, and a proxy over a storage that has it gives the same.
 */
export const SYNCING: unique symbol = Symbol('syncing');

/**
 * The storage's sync, as it says under `SYNCING`; nothing for a store of one place alone. The same
 * object each time for the same storage, so an effect or a memo that depends on the storage is not
 * started again by asking.
 */
export function syncOf(
  storage: StorageAdapter & { readonly [SYNCING]?: Syncing },
): Syncing | undefined {
  return storage[SYNCING];
}
