// What an open variant is of by now. Apart from `base.ts`, which the Library loads at once: only
// Analyze asks this.
import type { IndexEntry, StorageAdapter } from '@layerbench/core';
import { communityByNow } from '../community/by-now.js';
import { communityId } from '../community/ref.js';
import { customId } from '../custom/ref.js';
import { baseNow } from './base.js';

/** What an editor knows of the variant it has open: its base, and the lists it last read. */
export interface KnownBase {
  /** Its base when it was opened, as a link names it. */
  known: string | null;
  variants: readonly IndexEntry[];
  custom: readonly IndexEntry[];
}

/**
 * What the variant `id` is of by now, as a link names it, and the custom layouts there are: listed
 * when it is asked, as that may have been renamed in another tab since the variant was opened. The
 * lists last read stand in where storage gives none, and `known` for a variant that is not listed.
 */
export async function listBase(
  storage: StorageAdapter,
  id: string,
  { known, variants, custom }: KnownBase,
): Promise<{ ref: string; custom: readonly IndexEntry[] }> {
  const [own, layouts] = await Promise.all([
    storage.list('variants').catch(() => variants),
    storage.list('layouts').catch(() => custom),
  ]);
  return { ref: own.find((v) => v.id === id)?.base ?? known ?? '', custom: layouts };
}

/**
 * The layout to compare the variant `id` with, as a link names it: its base by now, or null where
 * that is gone. Storage is listed only for a variant of a custom layout, as no other is ever made one
 * of another layout (`moveVariants`), and a list can wait on GitHub for seconds; and the community's
 * layouts are waited for only where it is of one of them, and read again where it was made so since
 * the variant was opened, as the community may have accepted that one since they were read.
 */
export async function baseToCompare(
  storage: StorageAdapter,
  id: string,
  last: KnownBase,
): Promise<string | null> {
  const { ref, custom } =
    last.known !== null && customId(last.known) === null
      ? { ref: last.known, custom: last.custom }
      : await listBase(storage, id, last);
  const community =
    communityId(ref) === null ? [] : await communityByNow({ afresh: ref !== last.known });
  return baseNow(ref, { community, custom })?.ref ?? null;
}
