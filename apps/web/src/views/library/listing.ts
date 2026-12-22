import { type CompiledLayout, compileLayout, type Layout } from '@layerbench/core';

/**
 * The Library's list, worked out from the layouts it has and the choices in Rank and filter: which
 * layouts it lists, how each is shown, what the filters count, and what is left out and why. Pure:
 * the view keeps each result in a memo on what it takes, and the cache that keeps a typed layout the
 * same object.
 */

/** Where a listed layout comes from: it came with the app, from the community, or is the user's own. */
export type Origin = 'bundled' | 'community' | 'custom';

const KEY_PREFIX: Record<Origin, string> = { bundled: 'b', community: 'm', custom: 'c' };

/**
 * What a layout's score is kept under, here and in this browser's memory of the last ranking:
 * `b:<id>` for a bundled layout, `m:<id>` for a community one, `c:<id>` for a custom one. The only
 * place that spells it.
 */
export function listKey(origin: Origin, id: string): string {
  return `${KEY_PREFIX[origin]}:${id}`;
}

/** A bundled or community layout, with its id and as compiled. */
export interface Source {
  id: string;
  layout: Layout;
  compiled: CompiledLayout;
}

/** The layouts that come with the app, each under its id, or its name where it has none. */
export function bundledSources(layouts: readonly Layout[]): Source[] {
  return layouts.map((layout) => ({
    id: layout.id ?? layout.name,
    layout,
    compiled: compileLayout(layout),
  }));
}

/**
 * The community layouts. Each was compiled once when it was read; one that will not compile is left
 * out, which only keeps the list safe if one does not.
 */
export function communitySources(layouts: readonly Layout[]): Source[] {
  return layouts.flatMap((layout) => {
    try {
      return [{ id: layout.id as string, layout, compiled: compileLayout(layout) }];
    } catch {
      return [];
    }
  });
}

/** Why a custom document that is there would not open, as its card says it. */
export function readFailure(got: { why: string; unreachable?: true }): string {
  return got.unreachable ? `It could not be loaded: ${got.why}` : `It cannot be read: ${got.why}`;
}

/**
 * The custom layouts read, compiled. One that parses but will not compile is listed without its
 * board, saying why.
 */
export function compileCustom(layouts: ReadonlyMap<string, Layout>): {
  compiled: Map<string, CompiledLayout>;
  failed: Map<string, string>;
} {
  const compiled = new Map<string, CompiledLayout>();
  const failed = new Map<string, string>();
  for (const [id, layout] of layouts) {
    try {
      compiled.set(id, compileLayout(layout));
    } catch (e) {
      failed.set(id, readFailure({ why: e instanceof Error ? e.message : String(e) }));
    }
  }
  return { compiled, failed };
}

/**
 * Each layout as it is ranked, by its key: typed without the features left out by `typed`, which the
 * view gives a cache of its own, so that a layout typed once stays the same object while it and the
 * features left out do.
 */
export function rankedLayouts(
  bundled: readonly Source[],
  community: readonly Source[],
  custom: ReadonlyMap<string, CompiledLayout>,
  typed: (compiled: CompiledLayout) => CompiledLayout,
): Map<string, CompiledLayout> {
  const out = new Map<string, CompiledLayout>();
  for (const { id, compiled } of bundled) out.set(listKey('bundled', id), typed(compiled));
  for (const { id, compiled } of community) out.set(listKey('community', id), typed(compiled));
  for (const [id, compiled] of custom) out.set(listKey('custom', id), typed(compiled));
  return out;
}
