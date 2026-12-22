import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { BUNDLED_IDS } from '../src/layouts/bundled-ids.js';
import { movedCommunityFiles } from '../src/layouts/library-edit/cleanup.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * After a deploy, the cleanup of the community files whose layouts are bundled now (see
 * `.github/workflows/site.yml`, job `community-cleanup`): `pnpm community-cleanup`, which bundles
 * this file into `dist/` and runs it with Node. `COMMUNITY_CLEANUP` is a checkout of the
 * `layerbench-data` branch; the files are deleted there, and listed, for the job to commit. With no
 * `COMMUNITY_CLEANUP` it does nothing.
 *
 *   COMMUNITY_CLEANUP=<checkout> pnpm community-cleanup
 */
const data = process.env.COMMUNITY_CLEANUP;
if (data) {
  await withinTimeLimit('pnpm community-cleanup', 30_000, () => {
    const listing = readdirSync(join(data, 'community')).map((f) => `community/${f}`);
    const moved = movedCommunityFiles(listing, BUNDLED_IDS);
    for (const path of moved) rmSync(join(data, path));
    console.log(moved.length ? `deleted: ${moved.join(' ')}` : 'nothing to delete');
  });
}
