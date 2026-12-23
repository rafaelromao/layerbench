import type { IndexEntry, Layout } from '@layerbench/core';
import { useEffect, useState } from 'react';
import { readCustom } from '../../custom/read.js';
import { useStorage } from '../../storage/use-storage.js';
import { readFailure } from './listing.js';

/** The layouts read of those listed in an index, by id, and why each that would not open did not. */
export interface LayoutDocs {
  layouts: ReadonlyMap<string, Layout>;
  unreadable: ReadonlyMap<string, string>;
}

const NONE: LayoutDocs = { layouts: new Map(), unreadable: new Map() };

/**
 * The custom layouts, or the variants, of `entries`, read: they are listed from their index, and
 * ranking needs the documents themselves. One that would not open leaves the others listed.
 */
export function useLayoutDocs(
  collection: 'layouts' | 'variants',
  entries: readonly IndexEntry[],
): LayoutDocs {
  const storage = useStorage();
  const [docs, setDocs] = useState(NONE);
  useEffect(() => {
    if (entries.length === 0) {
      setDocs(NONE);
      return;
    }
    let cancelled = false;
    const read = async (id: string) => {
      if (collection === 'layouts') return readCustom(storage, 'layouts', id);
      const got = await readCustom(storage, 'variants', id);
      return got.status === 'read' ? { ...got, doc: got.doc.layout } : got;
    };
    (async () => {
      // All at once: from GitHub, each is a round trip of its own.
      const all = await Promise.all(entries.map(async ({ id }) => [id, await read(id)] as const));
      if (cancelled) return;
      const layouts = new Map<string, Layout>();
      const unreadable = new Map<string, string>();
      for (const [id, got] of all) {
        if (got.status === 'read') layouts.set(id, got.doc);
        else if (got.status === 'unreadable') unreadable.set(id, readFailure(got));
      }
      setDocs({ layouts, unreadable });
    })();
    return () => {
      cancelled = true;
    };
  }, [collection, entries, storage]);
  return docs;
}
