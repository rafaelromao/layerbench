import {
  getPreset,
  type RenumberedRule,
  type RuleSet,
  type StorageAdapter,
} from '@layerbench/core';
import { useEffect, useMemo, useState } from 'react';
import { sameStored } from '../storage/same-stored.js';
import { useSettled, useStorage } from '../storage/use-storage.js';
import { type CustomRead, customError, readCustom } from './read.js';
import { customId } from './ref.js';

/**
 * The rule set a reference names, as far as it is known: still being read, read, or not opened and
 * why. Always the one asked for, never the one asked for before.
 */
export type RuleSetState = {
  ref: string;
  /** The set's own name once read; its id until then, or when it will not open. */
  name: string;
} & (
  | { status: 'reading' }
  | {
      status: 'read';
      ruleSet: RuleSet;
      /** The rules given an id of their own as it was read, for Rules to say so. */
      renumbered?: RenumberedRule[];
    }
  | {
      status: 'failed';
      /** A faulty set comes `written`, for Rules to open and fix; nothing analyzes it. */
      failure: Exclude<CustomRead<RuleSet>, { status: 'read' }>;
      error: string;
    }
);

/**
 * Read the rule set a `rules=` reference names: a preset at once, a custom set from storage. Nothing
 * stands in while a custom set is read, or for one that will not open. Until sign-in is known,
 * storage is the browser's copy alone, which may lack a set or hold an older copy of it than
 * GitHub's, so the set is still being read until settled storage has answered.
 * When storage changes under it, the set is read again from the new storage and is still being read
 * until it answers; unchanged, it is the same object as before, so nothing is analyzed again. One
 * left for another reference is forgotten, so coming back to it reads it again.
 */
export function useRuleSet(ref: string): RuleSetState {
  const storage = useStorage();
  const settled = useSettled();
  const id = customId(ref);
  const [read, setRead] = useState<{
    ref: string;
    storage: StorageAdapter;
    /** Whether the storage it was read from was settled: only then is it the set for good. */
    settled: boolean;
    read: CustomRead<RuleSet>;
  } | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    void readCustom(storage, 'rulesets', id).then((r) => {
      if (cancelled) return;
      setRead((prev) => {
        if (prev?.ref !== ref) return { ref, storage, settled, read: r };
        // What settled storage said is kept until settled storage answers again, so that a set
        // unchanged there is the same object: a sign-in under way reads the browser's copy alone.
        if (prev.settled && !settled) return prev;
        // The same set read again is the same set: what is analyzed on it is not asked again.
        // Which of its rules were given an id as it was read is told of this read alone.
        const read =
          prev.read.status === 'read' && r.status === 'read' && sameStored(prev.read.doc, r.doc)
            ? { ...r, doc: prev.read.doc }
            : r;
        return { ref, storage, settled, read };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [ref, id, storage, settled]);

  // A set looked at before, and asked for again, may have been saved since: it is read afresh.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new reference is the trigger
  useEffect(() => () => setRead(null), [ref]);

  const preset = useMemo<RuleSetState | null>(() => {
    if (id !== null) return null;
    const ruleSet = getPreset(ref);
    return { ref, name: ruleSet.name ?? ref, status: 'read', ruleSet };
  }, [ref, id]);

  return useMemo<RuleSetState>(() => {
    if (preset) return preset;
    const known = id !== null && read?.ref === ref ? read : null;
    const name = id ?? ref;
    // Until settled storage has been read, the browser's copy may be behind GitHub's, or lack a
    // set only GitHub has: nothing is analyzed on it, nor said to be missing.
    if (!known?.settled) return { ref, name, status: 'reading' };
    // Only the storage now in use, once settled, can say what the set is: another one, signed in
    // since or found since, may hold it otherwise, or not at all.
    if (known.storage !== storage || !settled) return { ref, name, status: 'reading' };
    const r = known.read;
    if (r.status === 'read') {
      const { doc, renumbered } = r;
      const told = renumbered && { renumbered };
      return { ref, name: doc.name ?? name, status: 'read', ruleSet: doc, ...told };
    }
    return { ref, name, status: 'failed', failure: r, error: customError('rulesets', name, r) };
  }, [preset, id, ref, read, storage, settled]);
}
