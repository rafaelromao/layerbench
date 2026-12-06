import { bundledLayout, type PublicRef } from '@layerbench/core';
import { communityLayout, useCommunity } from '../community/community.js';
import { communityRef } from '../community/ref.js';

/** The layout reference Analyze and Compare open, or why a public address names none. */
export type PublicResolution =
  | { ok: true; ref: string }
  | { ok: false; reason: 'not-found' | 'unavailable'; name: string };

/**
 * What a public address's layout is, as published now: the bundled layouts are the ones in this
 * build, and the community ones are read from the public community source, never from this
 * browser's custom layouts or a snapshot. A bundled id that names nothing is not looked up anywhere
 * else, so a custom layout of the same name is never opened in its place.
 *
 * A community alias is the community layout while one has the id; once the layout is bundled under
 * that same id, the alias opens the bundled one. With neither it is not found, unless the community
 * source could not be read, which says nothing of whether the layout is there.
 */
export async function resolvePublicRef(ref: PublicRef): Promise<PublicResolution> {
  if (ref.kind === 'bundled') {
    return bundledLayout(ref.id)
      ? { ok: true, ref: ref.id }
      : { ok: false, reason: 'not-found', name: ref.id };
  }
  if (await communityLayout(ref.id)) return { ok: true, ref: communityRef(ref.id) };
  if (bundledLayout(ref.id)) return { ok: true, ref: ref.id };
  const { status } = useCommunity.getState();
  return {
    ok: false,
    reason: status === 'failed' || status === 'partial' ? 'unavailable' : 'not-found',
    name: `community:${ref.id}`,
  };
}
