import { BUNDLED_LAYOUTS, type IndexEntry, type StorageAdapter, sameName } from '@layerbench/core';
import { useMemo } from 'react';
import { communityByNow, useCommunity } from '../community/community.js';
import { communityId } from '../community/ref.js';
import { customId } from '../custom/ref.js';

type Named = { id?: string; name: string };

/** The layouts a variant can be of, as they are listed now. */
export interface Layouts {
  /** Those that come with the app: its own where none are given. */
  bundled?: readonly Named[];
  community: readonly Named[];
  custom: readonly Named[];
}

/** A layout variants are of: how a link names it, and what it is called. */
export interface Base {
  ref: string;
  name: string;
}

/**
 * The layout listed now that `ref`, a variant's base, names, or null where none is: it was removed,
 * or is not read yet, which this cannot tell.
 */
export function baseNow(
  ref: string,
  { bundled = BUNDLED_LAYOUTS, community, custom }: Layouts,
): Base | null {
  const find = (list: readonly Named[], id: string, as: string): Base | null => {
    const found = list.find((l) => l.id === id);
    return found ? { ref: as, name: found.name } : null;
  };
  const own = customId(ref);
  if (own !== null) return find(custom, own, ref);
  const shared = communityId(ref);
  if (shared === null) return find(bundled, ref, ref);
  // One the app has taken in since comes with it under the id it had, as its public page does.
  return find(community, shared, ref) ?? find(bundled, shared, shared);
}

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

/** Variants, each list by name: those of each layout listed, by how a link names it, and the rest. */
export interface GroupedVariants {
  of: ReadonlyMap<string, IndexEntry[]>;
  /** Those of a layout that is not listed. */
  alone: IndexEntry[];
}

export function groupVariants(variants: readonly IndexEntry[], layouts: Layouts): GroupedVariants {
  const of = new Map<string, IndexEntry[]>();
  const alone: IndexEntry[] = [];
  for (const variant of [...variants].sort(byName)) {
    const base = baseNow(variant.base ?? '', layouts);
    if (base === null) alone.push(variant);
    else of.set(base.ref, [...(of.get(base.ref) ?? []), variant]);
  }
  return { of, alone };
}

/** The order the pickers list layouts and variants in: by name, then by id. */
export const byName = (a: Named, b: Named) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
  (a.id ?? '').localeCompare(b.id ?? '');

/** What to call a variant's base that is not listed: its id, all that is known of it. */
export function unlistedName(ref: string): string {
  return customId(ref) ?? communityId(ref) ?? ref;
}

/**
 * What a list calls a variant: its own name first, which a narrow field has room for, and the name of
 * the layout it is of, or that layout's id where it is not listed. Two of one layout that share a
 * name, as renaming one can leave them, are told apart by the start of their ids.
 */
export function variantLabel(
  variant: IndexEntry,
  baseName: string | null,
  siblings: readonly IndexEntry[],
): string {
  const of = baseName ?? unlistedName(variant.base ?? '');
  const mark = twinMark(variant, siblings);
  return `${variant.name} (of ${of}${mark ? `, ${mark}` : ''})`;
}

/** What a list of one layout's variants calls each, told apart as `variantLabel` does. */
export function variantName(variant: IndexEntry, siblings: readonly IndexEntry[]): string {
  const mark = twinMark(variant, siblings);
  return mark ? `${variant.name} (${mark})` : variant.name;
}

function twinMark(variant: IndexEntry, siblings: readonly IndexEntry[]): string | null {
  const twin = siblings.some((v) => v.id !== variant.id && sameName(v.name, variant.name));
  return twin ? variant.id.slice(0, 4) : null;
}

/** The variants listed, grouped by the layouts there are now: the app's, the community's and `custom`. */
export function useGroupedVariants(
  variants: readonly IndexEntry[],
  custom: readonly IndexEntry[],
): GroupedVariants {
  const community = useCommunity((s) => s.layouts);
  return useMemo(
    () => groupVariants(variants, { community, custom }),
    [variants, community, custom],
  );
}
