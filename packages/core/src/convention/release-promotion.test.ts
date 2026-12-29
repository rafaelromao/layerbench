import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseYaml } from '../import/yaml.js';

// Publishing a release moves `main` to its tag, which is what deploys it. The two scripts of
// `release-please.yml` that do it run here as written, against repositories of this test's own.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const REPOSITORY = 'rafaelromao/layerbench';

interface Job {
  if?: string;
  needs?: string;
  environment?: string;
  permissions?: Record<string, string>;
  outputs?: Record<string, string>;
  steps: { id?: string; name?: string; if?: string; run?: string; env?: Record<string, string> }[];
}
const { jobs, on } = parseYaml(
  readFileSync(`${ROOT}.github/workflows/release-please.yml`, 'utf8'),
) as { jobs: Record<string, Job>; on: Record<string, unknown> };
const release = jobs['release-please'];
const { promote } = jobs;
const scriptOf = (job: Job, name: string) => {
  const run = job.steps.find((step) => step.name === name)?.run;
  if (!run) throw new Error(`release-please.yml has no step "${name}"`);
  return run;
};
const FIND = scriptOf(release, 'Find a release that main does not have');
const MOVE = scriptOf(promote, 'Move main to the release');

let dir = '';
let env: NodeJS.ProcessEnv = {};
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const commit = (message: string) => {
  git(join(dir, 'work'), 'commit', '-q', '--allow-empty', '-m', message);
  return git(join(dir, 'work'), 'rev-parse', 'HEAD');
};
const push = (...refs: string[]) => git(join(dir, 'work'), 'push', '-q', 'origin', ...refs);
const mainNow = () => git(join(dir, 'github.git'), 'rev-parse', 'refs/heads/main');

/** A script of the workflow, run in a checkout made as the job's is, with what it wrote out. */
function run(script: string, extra: Record<string, string> = {}) {
  const checkout = mkdtempSync(join(dir, 'job-'));
  git(dir, 'clone', '-q', '--branch', 'develop', join(dir, 'github.git'), checkout);
  const file = (name: string) => {
    const path = join(checkout, '.git', name);
    writeFileSync(path, '');
    return path;
  };
  const output = file('output');
  const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', script], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...env,
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: file('summary'),
      GITHUB_REPOSITORY: REPOSITORY,
      RUNNER_TEMP: dir,
      ...extra,
    },
  });
  return { status, said: `${stdout}${stderr}`, output: readFileSync(output, 'utf8') };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'release-promotion-'));
  const config = join(dir, 'gitconfig');
  // GitHub's address, over SSH, is the bare repository here.
  writeFileSync(
    config,
    [
      `[url "${join(dir, 'github.git')}"]`,
      `  insteadOf = git@github.com:${REPOSITORY}.git`,
      '[user]',
      '  name = Test',
      '  email = test@example.test',
      '',
    ].join('\n'),
  );
  env = { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' };
  git(dir, 'init', '-q', '--bare', '-b', 'develop', 'github.git');
  git(dir, 'init', '-q', '-b', 'develop', 'work');
  git(join(dir, 'work'), 'remote', 'add', 'origin', join(dir, 'github.git'));
  commit('chore(develop): release 0.6.0');
  git(join(dir, 'work'), 'tag', 'v0.6.0');
  push('develop', 'develop:main', 'v0.6.0');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('a published release', () => {
  const PROMOTE = { TAG: 'v0.7.0', DEPLOY_KEY: 'a key' };

  it('moves main to its tag, and not to what develop has by then', () => {
    commit('feat(web): a change');
    const released = commit('chore(develop): release 0.7.0');
    git(join(dir, 'work'), 'tag', 'v0.7.0');
    commit('feat(web): one merged since');
    push('develop', 'v0.7.0');

    expect(run(FIND).output).toBe('tag=v0.7.0\n');
    const moved = run(MOVE, PROMOTE);
    expect(moved.status, moved.said).toBe(0);
    expect(mainNow()).toBe(released);
    // Done, so the next run finds nothing to promote.
    expect(run(FIND).output).toBe('');
  });

  it('is not looked for in what is merged and not released', () => {
    commit('feat(web): a change');
    push('develop');
    expect(run(FIND).output).toBe('');
  });

  it('is refused, and main left as it is, when main has a commit the release lacks', () => {
    const work = join(dir, 'work');
    git(work, 'switch', '-q', '-c', 'aside');
    const onMain = commit('fix(web): put straight on main');
    push('aside:main');
    git(work, 'switch', '-q', 'develop');
    commit('chore(develop): release 0.7.0');
    git(work, 'tag', 'v0.7.0');
    push('develop', 'v0.7.0');

    const refused = run(MOVE, PROMOTE);
    expect(refused.status).toBe(1);
    expect(refused.said).toContain('::error::main has commits that v0.7.0 does not');
    expect(mainNow()).toBe(onMain);
  });

  it('says what is missing when the environment has no key', () => {
    const before = mainNow();
    const refused = run(MOVE, { ...PROMOTE, DEPLOY_KEY: '' });
    expect(refused.status).toBe(1);
    expect(refused.said).toContain('RELEASE_DEPLOY_KEY');
    expect(mainNow()).toBe(before);
  });
});

describe('the promotion job', () => {
  it('runs from develop alone, whenever main lacks a release, one the last run failed on included', () => {
    expect(on.push).toEqual({ branches: ['develop'] });
    expect(on).toHaveProperty('workflow_dispatch');
    expect(release.outputs).toEqual({ promote: `\${{ steps.promotion.outputs.tag }}` });
    const find = release.steps.at(-1);
    expect(find?.id).toBe('promotion');
    expect(find?.if).toBe(`\${{ !cancelled() }}`);
    expect(promote.needs).toBe('release-please');
    expect(promote.if).toBe(`\${{ !cancelled() && needs.release-please.outputs.promote != '' }}`);
  });

  it('holds the key in its last step, from an environment of its own, and runs nothing else', () => {
    expect(promote.environment).toBe('release');
    expect(promote.permissions).toEqual({ contents: 'read' });
    expect(promote.steps).toHaveLength(2);
    expect(promote.steps[1].env?.DEPLOY_KEY).toBe(`\${{ secrets.RELEASE_DEPLOY_KEY }}`);
    expect(JSON.stringify(promote.steps[0])).not.toContain('secrets.');
    expect(MOVE).not.toMatch(/\b(?:node|pnpm|npm)\b|--force|\+HEAD|push -f/);
    expect(MOVE).toContain('-o StrictHostKeyChecking=yes');
    // GitHub's host key, as the site's push has it, which `workflow-secrets.test.ts` checks.
    const [hostKey] = /github\.com ssh-ed25519 AAAA[\w+/=]+/.exec(MOVE) ?? [];
    expect(hostKey).toBeDefined();
    expect(readFileSync(`${ROOT}.github/workflows/site.yml`, 'utf8')).toContain(hostKey);
  });
});
