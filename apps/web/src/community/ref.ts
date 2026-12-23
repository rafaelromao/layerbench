import { isDocumentId } from '@layerbench/core';
import { COMMUNITY_PREFIX } from '../contract/share-contract.js';

/**
 * How a link names a community layout, one accepted into the Library from someone else, by its id:
 * `community:<id>`. The prefix is the share contract's, as the Worker reads such links too.
 */
export function communityRef(id: string): string {
  return `${COMMUNITY_PREFIX}${id}`;
}

/** Whether a reference is of that kind, by its prefix alone: what follows may be no id at all. */
export function isCommunityRef(ref: string): boolean {
  return ref.startsWith(COMMUNITY_PREFIX);
}

/** The id a reference names a community layout by, or null when it names none. */
export function communityId(ref: string): string | null {
  if (!isCommunityRef(ref)) return null;
  const id = ref.slice(COMMUNITY_PREFIX.length);
  return isDocumentId(id) ? id : null;
}

/** How a link names a layout of the Library's or the community's, given which it is and its id. */
export function sourceRef({ kind, id }: { kind: 'bundled' | 'community'; id: string }): string {
  return kind === 'community' ? communityRef(id) : id;
}
