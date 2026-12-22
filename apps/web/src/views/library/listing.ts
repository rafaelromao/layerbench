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
