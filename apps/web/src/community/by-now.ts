// Apart from `community.ts`, which the Library loads at once: only Analyze waits like this.
import type { Layout } from '@layerbench/core';
import { readCommunityOnce, refreshCommunity, useCommunity } from './community.js';

/** How long to wait for the community's layouts, before those last read stand in. */
const COMMUNITY_WAIT_MS = 2500;

/**
 * The community layouts as the branch has them now; or, where it is slow to answer or cannot be read,
 * as last read: for an answer someone is waiting on. They are read once a load, or, `afresh`, again:
 * for one accepted since.
 */
export async function communityByNow({ afresh = false } = {}): Promise<Layout[]> {
  await Promise.race([
    (afresh ? refreshCommunity() : readCommunityOnce()).catch(() => {}),
    new Promise((wait) => setTimeout(wait, COMMUNITY_WAIT_MS)),
  ]);
  return useCommunity.getState().layouts;
}
