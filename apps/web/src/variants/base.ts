import { BUNDLED_LAYOUTS, type IndexEntry } from '@layerbench/core';
import { useMemo } from 'react';
import { useCommunity } from '../community/community.js';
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
  const find = (list: readonly Named[], id: string): Base | null => {
    const found = list.find((l) => l.id === id);
    return found ? { ref, name: found.name } : null;
  };
  const own = customId(ref);
  if (own !== null) return find(custom, own);
  const shared = communityId(ref);
  if (shared !== null) return find(community, shared);
  return find(bundled, ref);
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

const byName = (a: IndexEntry, b: IndexEntry) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);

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
