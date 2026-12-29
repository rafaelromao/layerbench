import { type Layout, parsePublicSegment, publicSegment } from '@layerbench/core';
import type { CommunityRead } from '../community/community.js';
import { communityRef } from '../community/ref.js';

/** An ID is its own URL segment: this fails for anything the public codec would not write. */
export function segment(id: string): string {
  const ref = parsePublicSegment(id);
  if (!ref || publicSegment(ref) !== id) throw new Error(`${id} has no public address`);
  return id;
}

/** A layout a public URL can name: by its stable public ID, never by its display name. */
export interface PublicEntry {
  id: string;
  layout: Layout;
  source: 'bundled' | 'community';
}

/**
 * Explicit legacy aliases, `old public ID → current public ID`, for a layout whose ID moved. A
 * community layout bundled under the same ID needs none: see `publicAliases`.
 */
export const LEGACY_ALIASES: Readonly<Record<string, string>> = {};

/**
 * The layouts with public pages: every bundled layout, then every community layout that read and
 * validated, in that order, the community ones under the `community:` namespace. A community
 * document that could not be read is no evidence of removal, so it fails the build instead of
 * silently dropping a published page.
 */
export function publicEntries(bundled: Layout[], community: CommunityRead[]): PublicEntry[] {
  const unread = community.filter((c) => c.status === 'unread').map((c) => c.id);
  if (unread.length > 0) {
    throw new Error(`Community layouts could not be read: ${unread.join(', ')}`);
  }
  const entries: PublicEntry[] = [];
  for (const layout of bundled) {
    if (layout.id) entries.push({ id: layout.id, layout, source: 'bundled' });
  }
  for (const read of community) {
    if (read.status === 'read') {
      entries.push({ id: communityRef(read.id), layout: read.layout, source: 'community' });
    }
  }
  const seen = new Set<string>();
  for (const e of entries) {
    segment(e.id);
    if (seen.has(e.id)) throw new Error(`Duplicate public layout ID ${e.id}`);
    seen.add(e.id);
  }
  return entries;
}

/**
 * Aliases that still lead somewhere: `explicit` ones, and `community:<id>` for a bundled `<id>` that
 * no community layout holds any more, which is how a community layout that was bundled looks. An
 * alias never shadows a layout that exists, and one whose target is gone is dropped, so a removal
 * is a not-found state and never a different layout.
 */
export function publicAliases(
  entries: PublicEntry[],
  moved: readonly string[] = [],
  explicit: Readonly<Record<string, string>> = LEGACY_ALIASES,
): Record<string, string> {
  const ids = new Set(entries.map((e) => e.id));
  const out: Record<string, string> = {};
  const add = (from: string, to: string) => {
    if (!ids.has(from) && ids.has(to) && from !== to) out[from] = to;
  };
  for (const id of moved) add(communityRef(id), id);
  for (const [from, to] of Object.entries(explicit)) add(from, to);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** The entry a public ID names: itself, else its alias's target, else nothing. */
export function resolvePublic(
  id: string,
  entries: PublicEntry[],
  aliases: Readonly<Record<string, string>>,
): PublicEntry | null {
  const direct = entries.find((e) => e.id === id);
  if (direct) return direct;
  const target = aliases[id];
  return target ? (entries.find((e) => e.id === target) ?? null) : null;
}
