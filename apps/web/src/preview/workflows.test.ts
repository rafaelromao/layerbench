import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../../../../.github/workflows', name), 'utf8');

describe('publication workflows', () => {
  const site = read('site.yml');
  const ci = read('ci.yml');
  // The push of the site, by where it goes: the remote and the branch.
  const PUSH = 'layerbench.github.io.git HEAD:main';

  it('publishes on a release, an accepted community change and by hand, through one path', () => {
    expect(site).toMatch(/workflow_call:/);
    expect(site).toMatch(/workflow_dispatch:/);
    // The index workflow starts it on main once it has listed the layouts. A `workflow_run` would
    // run on the default branch, develop, which may not publish.
    expect(site).not.toMatch(/workflow_run/);
    const index = read('../../data-branch/.github/workflows/community-index.yml');
    expect(index).toMatch(/^ {2}actions: write$/m);
    const publish = 'gh workflow run site.yml --repo "$GITHUB_REPOSITORY" --ref main';
    expect(index.indexOf(publish)).toBeGreaterThan(
      index.indexOf('git push origin HEAD:layerbench-data'),
    );
    // ci.yml no longer pushes the site itself: it calls the shared path, which does, once.
    expect(ci).toMatch(/uses: \.\/\.github\/workflows\/site\.yml/);
    expect(ci).not.toMatch(/\bgit\b[^\n]*\bpush\b|HEAD:main/);
    expect(site.split(PUSH)).toHaveLength(2);
  });

  it('serializes publications, never cancels a running one, and never lets a run write with the job token', () => {
    expect(site).toMatch(/concurrency:\s+group: site-publish\s+cancel-in-progress: false/);
    expect(site).toMatch(/^permissions:\n {2}contents: read$/m);
    // The job token's `permissions`, in either job; the App's token is asked for `contents` by
    // `permission-contents`, which is not the job token's.
    expect(site).not.toMatch(/(?<!permission-)contents: write/);
    expect(site).toMatch(/environment:\s+name: app/);
  });

  it('checks freshness and the catalog before it replaces the site, and builds only on standard runners', () => {
    expect(site.indexOf('steps.fresh.outputs.publish')).toBeGreaterThan(-1);
    expect(site.indexOf('run: pnpm --filter @layerbench/web run catalog')).toBeLessThan(
      site.indexOf('publish-assets.mjs'),
    );
    expect(site.indexOf('publish-assets.mjs')).toBeLessThan(site.indexOf(PUSH));
    expect(site).toMatch(/runs-on: ubuntu-latest/);
    expect(site).not.toMatch(/self-hosted|larger|ubuntu-latest-/);
  });

  it('moves a bundled community layout out after a publication, not after one deploy job', () => {
    // A publication waiting behind another is replaced by a newer one: the cleanup follows
    // whichever run publishes, so it is not lost with the replaced one.
    expect(ci).not.toMatch(/community-cleanup:/);
    expect(site).toMatch(
      /community-cleanup:\s+needs: publish\s+if: needs\.publish\.result == 'success'/,
    );
    // It checks out the revision the publication built, never main as it is by then.
    expect(site).toMatch(/outputs:\s+app: \$\{\{ steps\.revisions\.outputs\.app \}\}/);
    const cleanup = site.slice(site.indexOf('community-cleanup:'));
    expect(cleanup).toMatch(/ref: \$\{\{ needs\.publish\.outputs\.app \}\}/);
    expect(cleanup).not.toMatch(/ref: \$\{\{ inputs\.sha \|\| 'main' \}\}/);
    expect(site.indexOf(PUSH)).toBeGreaterThan(-1);
    expect(site.indexOf('community-cleanup:')).toBeGreaterThan(site.indexOf(PUSH));
  });
});
