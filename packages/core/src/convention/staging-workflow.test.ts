import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The `staging` workflow deploys whatever revision it is asked for, with a Cloudflare token that can
// reach production's database, and its Workers unless it is limited to staging's. It cannot be run
// here, so what keeps the two apart is held to its text.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const WORKFLOWS = `${ROOT}.github/workflows/`;
const read = (name: string) =>
  readFileSync(`${WORKFLOWS}${name}`, 'utf8').replace(/^[ \t]*#.*\n/gm, '');
const STAGING = read('staging.yml');
const expression = (value: string) => `\${{ ${value} }}`;

/** One job, from its name to the next job's. */
function job(name: string): string {
  const start = STAGING.indexOf(`\n  ${name}:\n`);
  if (start < 0) return '';
  const next = STAGING.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/);
  return next < 0 ? STAGING.slice(start) : STAGING.slice(start, start + 1 + next);
}
/** The steps of a job, each from its dash to the next. */
const stepsOf = (text: string) => text.split(/\n {6}- /).slice(1);
const build = job('build');
const deploy = job('deploy');
const at = (text: string, part: string | RegExp) => {
  const found = typeof part === 'string' ? text.indexOf(part) : text.search(part);
  expect(found, String(part)).toBeGreaterThan(-1);
  return found;
};

describe('the staging workflow', () => {
  it('writes a script that starts with a quote in a block, as YAML ends an inline one there', () => {
    expect(STAGING).not.toMatch(/^\s+(?:- )?run: ["']/m);
    expect(STAGING).toMatch(/run: \|\n\s+"\$WRANGLER"/);
  });

  it('starts for a push to develop and by hand, one run at a time, each left to finish', () => {
    expect(STAGING).toMatch(
      /^on:\n {2}push:\n {4}branches: \[develop\]\n {2}workflow_dispatch:\n {4}inputs:\n {6}ref:\n/m,
    );
    for (const event of ['pull_request', 'pull_request_target', 'workflow_run', 'schedule'])
      expect(STAGING).not.toMatch(new RegExp(`^ {2}${event}:`, 'm'));
    expect(STAGING).toMatch(/^concurrency:\n {2}group: staging\n {2}cancel-in-progress: false$/m);
    expect(STAGING).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  it("is no part of production's workflows", () => {
    for (const name of readdirSync(WORKFLOWS).filter((file) => file !== 'staging.yml')) {
      expect(read(name), name).not.toMatch(/staging\.yml|workflows: \[[^\]]*staging/);
    }
    for (const theirs of [
      'APP_DEPLOY_KEY',
      'LAYERBENCH_APP',
      'site.yml',
      'worker/wrangler.jsonc -',
    ])
      expect(deploy).not.toContain(theirs);
  });

  it('never writes the revision asked for into a script', () => {
    const uses = STAGING.split('\n').filter((line) => /\binputs\.ref\b/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    // A push has none, and stages what was pushed.
    for (const line of uses)
      expect(line).toMatch(/^\s+(?:ref|REF): \$\{\{ inputs\.ref \|\| github\.sha \}\}$/);
  });
});

describe('the staging build', () => {
  it('refuses a revision that no branch or tag here contains, before running any of it', () => {
    // Not `git branch -r`: the checkout keeps a pull request's ref under `refs/remotes/pull`, which
    // that lists too, so a fork's would pass.
    const guard = 'git for-each-ref --contains HEAD refs/remotes/origin refs/tags';
    expect(at(build, guard)).toBeLessThan(at(build, 'pnpm install'));
    expect(build).not.toContain('git branch');
    expect(build).toContain('fetch-depth: 0');
  });

  it('holds no secret and no environment', () => {
    expect(build).not.toMatch(/\bsecrets\b|github\.token|^ {4}environment:/m);
    expect(build).not.toMatch(/persist-credentials: true/);
    expect(build.match(/uses: actions\/checkout@/g)?.length).toBe(
      build.match(/persist-credentials: false/g)?.length,
    );
  });

  it("can neither read nor write a cache, as production's build restores the default branch's", () => {
    // GitHub gives the jobs a cache token that opens nothing, so this holds whatever the revision
    // runs. A job's own value would override it.
    expect(STAGING).toMatch(/^cache-mode: none$/m);
    expect(STAGING.match(/cache-mode:/g)).toHaveLength(1);
    // Nor does the setup action try, as it does by itself for a package.json that names its
    // package manager.
    expect(STAGING.match(/uses: actions\/setup-node@/g)?.length).toBe(
      STAGING.match(/package-manager-cache: false/g)?.length,
    );
    expect(STAGING).not.toMatch(/^\s+cache:|actions\/cache/m);
  });

  it("is made for staging's addresses, with sharing on and no analytics", () => {
    for (const setting of [
      `VITE_AUTH_ORIGIN: ${expression('steps.names.outputs.auth')}`,
      `VITE_PUBLIC_ORIGIN: ${expression('steps.names.outputs.site')}`,
      `PREVIEW_URL: ${expression('steps.names.outputs.site')}`,
      "VITE_SNAPSHOT_SHARING_ENABLED: 'true'",
      `VITE_BUILD_COMMIT: ${expression('steps.revisions.outputs.app')}`,
      `PREVIEW_APP_REVISION: ${expression('steps.revisions.outputs.app')}`,
    ])
      expect(build).toContain(setting);
    expect(build).not.toMatch(/ANALYTICS|vars\./);
    // The names come from develop, not from the revision.
    expect(build).toContain('node develop/worker/staging.mjs names');
    expect(build).toMatch(/ref: \$\{\{ github\.sha \}\}\n {10}path: develop\n/);
  });

  it("says when the revision is too old to know staging's address", () => {
    expect(build).toMatch(/grep -rqF .*\n.*::warning::/);
  });
});

describe('the staging deployment', () => {
  const steps = stepsOf(deploy);
  const holders = steps.filter((step) => /\bsecrets\b/.test(step));

  it("runs develop's scripts in the staging environment, from develop alone", () => {
    expect(deploy).toMatch(/^ {4}environment:\n {6}name: staging$/m);
    // Its address is develop's word too, not the build's.
    expect(deploy).toContain(`url: ${expression('steps.names.outputs.site')}`);
    expect(deploy).toContain('needs: build');
    // The run's own commit, which is develop's as no other branch passes the build's first step.
    expect(deploy).toMatch(
      /uses: actions\/checkout@.*\n {8}with:\n {10}ref: \$\{\{ github\.sha \}\}\n/,
    );
    expect(stepsOf(build)[0]).toMatch(/^if: github\.ref != 'refs\/heads\/develop'\n[\s\S]*exit 1/);
  });

  it('stops, saying what is missing, before it does anything without its credentials', () => {
    const [first] = steps;
    expect(first).toContain('test -n "$CLOUDFLARE_API_TOKEN"');
    expect(first).toContain('test -n "$CLOUDFLARE_ACCOUNT_ID"');
    expect(first).toContain('::error::');
  });

  it("gives Cloudflare's token to its own steps, where no code of the revision runs", () => {
    expect(STAGING.replace(deploy, '')).not.toMatch(/\bsecrets\b/);
    expect(deploy.slice(0, deploy.indexOf('\n    steps:'))).not.toMatch(/\bsecrets\b/);
    expect(deploy).not.toMatch(/pnpm (?:build|run|exec|dlx|--filter)|\bnp[mx]\b|\bgit\b/);
    for (const step of holders) {
      expect(step).not.toMatch(/node (?!worker\/staging\.mjs)|\bpnpm\b/);
      expect(step).not.toMatch(/^ {8}uses:|^uses:/m);
    }
  });

  it("installs Wrangler alone, by develop's lockfile, before any step has the token", () => {
    const install = 'pnpm install --dir worker/wrangler --frozen-lockfile --ignore-scripts';
    expect(deploy.match(/pnpm install.*/g)).toEqual([install]);
    const installed = steps.findIndex((step) => step.includes(install));
    expect(holders).not.toContain(steps[installed]);
    // The first step holds it to see that it is there, and runs nothing.
    const used = steps.findIndex((step, i) => i > 0 && holders.includes(step));
    expect(installed).toBeLessThan(used);
    // Both jobs run that copy, by its path: `dlx` would resolve its dependencies anew.
    const copy = 'worker/wrangler/node_modules/.bin/wrangler';
    expect(deploy).toContain(`WRANGLER: ${expression('github.workspace')}/${copy}`);
    expect(build).toContain(`WRANGLER: ${expression('github.workspace')}/develop/${copy}`);
    expect(build).toContain(install.replace('--dir ', '--dir develop/'));
    expect(STAGING).not.toMatch(/\bdlx\b|wrangler@/);
  });

  it('has a lockfile that names one exact file for Wrangler and all it brings', () => {
    const folder = `${ROOT}worker/wrangler/`;
    const { dependencies, packageManager } = JSON.parse(
      readFileSync(`${folder}package.json`, 'utf8'),
    );
    // The pnpm the workflow sets up, so none is fetched in its place.
    expect(packageManager).toBe(
      JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).packageManager,
    );
    expect(Object.keys(dependencies)).toEqual(['wrangler']);
    expect(dependencies.wrangler).toMatch(/^\d+\.\d+\.\d+$/);
    const lock = readFileSync(`${folder}pnpm-lock.yaml`, 'utf8');
    expect(lock).toContain(`\n  wrangler@${dependencies.wrangler}:\n`);
    const packages = lock.slice(lock.indexOf('\npackages:\n'), lock.indexOf('\nsnapshots:\n'));
    const entries = packages.match(/^ {2}\S.*:$/gm) ?? [];
    expect(entries.length).toBeGreaterThan(50);
    expect(packages.match(/^ {4}resolution: \{integrity: sha512-[\w+/=]+\}$/gm)).toHaveLength(
      entries.length,
    );
  });

  it('uses the Wrangler the documents have a person run, which they name by its exact version', () => {
    const { dependencies } = JSON.parse(
      readFileSync(`${ROOT}worker/wrangler/package.json`, 'utf8'),
    );
    // Every Markdown, JSONC and YAML file in the repository, but what a release or a lockfile wrote.
    const files = ['*.md', '*.jsonc', '*.yml', '*.yaml', ':!CHANGELOG.md', ':!*pnpm-lock.yaml'];
    const listed = execFileSync('git', ['ls-files', '-z', ...files], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    // A command that names no version, or a version, exact or not.
    const wrangler =
      /\b(?:dlx|npx|pnpx)(?: -\S+)* wrangler\b(?!@)|\bwrangler@[\w^~*-]*(?:\.[\w-]+)*/g;
    const named = listed
      .split('\0')
      .filter(Boolean)
      .flatMap((file) =>
        readFileSync(`${ROOT}${file}`, 'utf8')
          .split('\n')
          .flatMap((line, i) =>
            [...line.matchAll(wrangler)].map(([text]) => ({ at: `${file}:${i + 1}`, text })),
          ),
      );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter(({ text }) => text !== `wrangler@${dependencies.wrangler}`)).toEqual([]);
  });

  it('unpacks what the build made outside the checkout, in a folder that was not there', () => {
    expect(deploy).toMatch(/mkdir "\$RUNNER_TEMP\/handed"\n/);
    expect(deploy).toMatch(/tar -xzf \S+ -C "\$RUNNER_TEMP\/handed"/);
    expect(deploy).not.toContain('mkdir -p');
  });

  it('migrates its own database, then deploys, then checks', () => {
    const order = [
      'd1 list --json',
      'd1 create "$DATABASE"',
      'staging.mjs render',
      'd1 migrations apply "$DATABASE" --remote -c "$CONFIG/auth.json"',
      'deploy -c "$CONFIG/auth.json"',
      'secret put SESSION_SECRET -c "$CONFIG/auth.json"',
      'deploy -c "$CONFIG/site.json"',
      'node worker/staging-smoke.mjs "$REVISION"',
    ].map((part) => at(deploy, part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Everything after the lookup names a rendered configuration, never production's.
    for (const [command] of deploy.matchAll(/"\$WRANGLER" (?:deploy|secret|d1 migrations).*/g))
      expect(command).toMatch(/-c "\$CONFIG\/(?:auth|site)\.json"/);
    expect(deploy).not.toMatch(/continue-on-error|\|\| true/);
  });

  it('makes a session key once, and never takes an unreadable list of secrets for none', () => {
    const step = steps.find((s) => s.includes('SESSION_SECRET')) ?? '';
    // A list that fails, or is no list, stops the step at an assignment, before a key is made.
    expect(step).toMatch(/set -euo pipefail\n\s+secrets=\$\("\$WRANGLER" secret list/);
    expect(step).toMatch(/has_key=\$\(jq -n .*type == "array".*SESSION_SECRET.*error\(.*\)\n/);
    expect(step).toContain('if [ "$has_key" = false ]');
    expect(step).toContain('openssl rand -base64 32');
    expect(step).toContain('if [ -n "$STAGING_CLIENT_SECRET" ]');
  });
});
