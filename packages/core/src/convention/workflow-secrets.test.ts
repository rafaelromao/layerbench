import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The workflows run from main and cannot be run here, so what keeps a credential away from the code
// a job installs is held to their text: which step is given the deploy key, what the App's token is
// asked for, and that git runs no hook where a credential follows an install. Every workflow is
// read, the community branch's starting one too, not only those that hold a secret.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const WORKFLOWS = `${ROOT}.github/workflows`;
const COMMUNITY_WORKFLOW = `${ROOT}data-branch/.github/workflows/community-index.yml`;

interface Step {
  /** `site.yml / publish`, to name it by. */
  job: string;
  /** Whether it is the last step of its job. */
  last: boolean;
  /** The step as written, from after its dash, without comment lines. */
  text: string;
}

/** A workflow without its comment lines: a comment that names a secret or a command holds none. */
const uncommented = (workflow: string) => workflow.replace(/^[ \t]*#.*(?:\n|$)/gm, '');

/** The jobs of a workflow, each from its two-space key under `jobs:` to the next. */
function jobsOf(workflow: string): { name: string; text: string }[] {
  const jobs = uncommented(workflow).split(/^jobs:\n/m)[1] ?? '';
  return jobs
    .split(/^ {2}(?=[\w-]+:[ \t]*$)/m)
    .filter((text) => /^[\w-]+:/.test(text))
    .map((text) => ({ name: text.slice(0, text.indexOf(':')), text }));
}

/**
 * The steps of every job of a workflow, each from its six-space dash to the next, or to a line at
 * the job's level or above: a key the job has after its steps is the job's, not its last step's.
 */
function stepsOf(file: string, workflow: string): Step[] {
  return jobsOf(workflow).flatMap(({ name, text }) => {
    const steps = text.split(/\n {6}- /).slice(1);
    return steps.map((step, i) => ({
      job: `${file} / ${name}`,
      last: i === steps.length - 1,
      text: step.split(/\n(?= {0,4}\S)/)[0],
    }));
  });
}

/**
 * The keys under `with` or `env` of a step, each with its value as written (the first line of a
 * block value). Lines deeper than a key, and blank ones, are passed over; the first line at the
 * step's own level ends them.
 */
function entriesOf(step: Step, key: 'with' | 'env'): Record<string, string> {
  const lines = step.text.split('\n');
  const heading = new RegExp(`^${key}:[ \\t]*(?:#.*)?$`);
  const at = lines.findIndex((line, i) => heading.test(i === 0 ? line : line.replace(/^ {8}/, '')));
  const entries: Record<string, string> = {};
  if (at < 0) return entries;
  for (const line of lines.slice(at + 1)) {
    if (line.trim() === '' || /^ {11}/.test(line)) continue;
    const entry = /^ {10}([\w-]+):[ \t]*(.*)$/.exec(line);
    if (!entry) break;
    entries[entry[1]] = entry[2];
  }
  return entries;
}

/** What a step runs: the line after `run:`, or the block under it. */
function scriptOf(step: Step): string {
  const lines = step.text.split('\n');
  const at = lines.findIndex((line, i) => (i === 0 ? /^run:/ : /^ {8}run:/).test(line));
  if (at < 0) return '';
  const inline = lines[at].replace(/^ *run:[ \t]*/, '');
  if (!/^[|>][-+]?$/.test(inline)) return inline;
  const block: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() !== '' && !line.startsWith(' '.repeat(10))) break;
    block.push(line.slice(10));
  }
  // The last step of a job ends with the blank line before the next job, which is not its script's.
  return block.join('\n').replace(/\n+$/, '');
}

const actionOf = (step: Step) => /^(?: {8})?uses:[ \t]*([^\s@]+)@/m.exec(step.text)?.[1] ?? '';
/** Where a script calls a command: a word of its own, not `.git` or `git@`. */
const COMMAND = (command: string) => new RegExp(`(?<=^|[\\s;&|(\`])${command}(?=\\s)`, 'gm');
const calls = (step: Step, command: string) => COMMAND(command).test(scriptOf(step));
/** A secret in any form, the job's token, or a token a step made, in an expression. */
const CREDENTIAL = /\$\{\{[^}]*(?:\bsecrets\b|\bgithub\.token\b|\.outputs\.token\b)[^}]*\}\}/g;
const credentialsIn = (text: string) => text.match(CREDENTIAL)?.length ?? 0;
const holdsCredential = (step: Step) => credentialsIn(step.text) > 0;

const SOURCES = [
  ...readdirSync(WORKFLOWS)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .map((name) => ({ name, text: readFileSync(`${WORKFLOWS}/${name}`, 'utf8') })),
  { name: 'community-index.yml', text: readFileSync(COMMUNITY_WORKFLOW, 'utf8') },
];
const STEPS = SOURCES.flatMap(({ name, text }) => stepsOf(name, text));
const JOBS = [...new Set(STEPS.map((step) => step.job))];
const jobSteps = (job: string) => STEPS.filter((step) => step.job === job);

describe('reading a workflow', () => {
  // Names the repository has none of, so nothing here can be read from a real workflow.
  // A GitHub expression is `${{ … }}`; here it is written `\${{ … }}`, as a template string holds it.
  const sample = `name: sample
env:
  AT_THE_TOP: \${{ secrets.SAMPLE_TOP }}
jobs:
  first-job:
    runs-on: ubuntu-latest
    steps:
      # git push, said in a comment: \${{ secrets.IN_A_COMMENT }}
      - uses: owner/fetch@0123 # v1.0.0
        with: # what it is given
          persist-credentials: false
          notes: |
            a block value, passed over

          depth: 1
      - run: pnpm install --frozen-lockfile
      - if: always()
        env:
          TOKEN: \${{ steps.made.outputs.token }}
          OTHER: \${{ vars.OTHER }}
        run: |
          cd elsewhere
          # pnpm in a comment of the script
          echo "at $(git rev-parse HEAD), \`git log -1\`"
  second-job:
    uses: ./.github/workflows/other.yml
    secrets: inherit
  third-job:
    steps:
      - env:
          KEY: \${{ secrets.SAMPLE_KEY }}
          ALL: \${{ toJSON(secrets['SAMPLE_ALL'] && secrets) }}
        run: echo github pnpmfile x.git git@host
    env:
      AFTER_THE_STEPS: \${{ secrets.SAMPLE_AFTER }}
`;
  const steps = stepsOf('sample.yml', sample);

  it('finds each job and its steps, and which is the last', () => {
    expect(jobsOf(sample).map(({ name }) => name)).toEqual([
      'first-job',
      'second-job',
      'third-job',
    ]);
    expect(steps.map(({ job, last }) => [job, last])).toEqual([
      ['sample.yml / first-job', false],
      ['sample.yml / first-job', false],
      ['sample.yml / first-job', true],
      ['sample.yml / third-job', true],
    ]);
  });

  it('reads what a step uses, is given and runs, and nothing from a comment', () => {
    expect(steps.map(actionOf)).toEqual(['owner/fetch', '', '', '']);
    expect(entriesOf(steps[0], 'with')).toEqual({
      'persist-credentials': 'false',
      notes: '|',
      depth: '1',
    });
    expect(entriesOf(steps[2], 'env')).toEqual({
      TOKEN: `\${{ steps.made.outputs.token }}`,
      OTHER: `\${{ vars.OTHER }}`,
    });
    expect(entriesOf(steps[3], 'env')).toEqual({
      KEY: `\${{ secrets.SAMPLE_KEY }}`,
      ALL: `\${{ toJSON(secrets['SAMPLE_ALL'] && secrets) }}`,
    });
    expect(entriesOf(steps[1], 'env')).toEqual({});
    expect(scriptOf(steps[1])).toBe('pnpm install --frozen-lockfile');
    expect(scriptOf(steps[2])).toBe('cd elsewhere\necho "at $(git rev-parse HEAD), `git log -1`"');
    expect(scriptOf(steps[3])).toBe('echo github pnpmfile x.git git@host');
    expect(steps.map((step) => step.text).join('\n')).not.toMatch(/comment/);
  });

  it('tells a command from a word that holds its name, and a credential from a variable', () => {
    expect(steps.map((step) => calls(step, 'pnpm'))).toEqual([false, true, false, false]);
    expect(steps.map((step) => calls(step, 'git'))).toEqual([false, false, true, false]);
    expect([...scriptOf(steps[2]).matchAll(COMMAND('git'))]).toHaveLength(2);
    expect(steps.map(holdsCredential)).toEqual([false, false, true, true]);
    // The ones at the top and after the third job's steps are in no step, the comment's is no
    // credential, and a secret is one in whatever form it is named.
    expect(credentialsIn(uncommented(sample))).toBe(5);
    expect(steps.reduce((n, step) => n + credentialsIn(step.text), 0)).toBe(3);
    expect(credentialsIn(steps[3].text)).toBe(2);
    expect(steps[3].text).not.toContain('AFTER_THE_STEPS');
  });
});

describe('the workflows as read', () => {
  it('yields every step that uses an action or runs a script, in every file', () => {
    for (const { name, text } of SOURCES) {
      const bare = uncommented(text);
      const lines = bare.match(/^ *(?:- )?(?:uses|run):/gm)?.length ?? 0;
      const ofJobs = bare.match(/^ {4}uses:/gm)?.length ?? 0;
      const found = stepsOf(name, text).filter((step) => actionOf(step) || scriptOf(step));
      expect(found.length, name).toBeGreaterThan(0);
      expect(found.length + ofJobs, name).toBe(lines);
    }
  });

  it('gives every credential in a step, never to a whole job or workflow', () => {
    for (const { name, text } of SOURCES) {
      const inSteps = stepsOf(name, text).reduce((n, step) => n + credentialsIn(step.text), 0);
      expect(inSteps, name).toBe(credentialsIn(uncommented(text)));
    }
  });
});

describe('the deploy key', () => {
  const PAGES = 'layerbench/layerbench.github.io';
  const checkouts = STEPS.filter((step) => actionOf(step) === 'actions/checkout');

  it('is given to no checkout', () => {
    expect(checkouts.length).toBeGreaterThan(10);
    for (const step of checkouts) {
      expect(entriesOf(step, 'with'), step.job).not.toHaveProperty('ssh-key');
    }
    for (const { name, text } of SOURCES) {
      expect(uncommented(text), name).not.toMatch(/\bssh-key\s*:/);
    }
  });

  it('is not kept, nor any credential, by a checkout of a job that installs dependencies', () => {
    const installing = JOBS.filter((job) =>
      jobSteps(job).some((step) => /\bpnpm install\b/.test(scriptOf(step))),
    );
    expect(installing).toContain('site.yml / publish');
    expect(installing).toContain('library-edit.yml / apply');
    for (const job of installing) {
      const given = jobSteps(job)
        .filter((step) => actionOf(step) === 'actions/checkout')
        .map((step) => entriesOf(step, 'with'));
      expect(given.length, job).toBeGreaterThan(0);
      for (const inputs of given) {
        expect(inputs['persist-credentials'], job).toBe('false');
        expect(inputs, job).not.toHaveProperty('token');
        expect(inputs, job).not.toHaveProperty('ssh-key');
      }
    }
  });

  it('is not what the site is checked out with', () => {
    const site = checkouts.filter((step) => entriesOf(step, 'with').repository === PAGES);
    expect(site.map((step) => step.job)).toEqual(['site.yml / publish']);
    expect(entriesOf(site[0], 'with')).toEqual({
      repository: PAGES,
      ref: 'main',
      path: 'site',
      'persist-credentials': 'false',
    });
  });

  const holders = STEPS.filter((step) => step.text.includes('APP_DEPLOY_KEY'));

  it('is in one place, the last step of the job that publishes, after all that runs code', () => {
    const named = SOURCES.reduce(
      (n, { text }) => n + (uncommented(text).match(/APP_DEPLOY_KEY/g)?.length ?? 0),
      0,
    );
    expect(named).toBe(1);
    expect(holders.map(({ job, last }) => [job, last])).toEqual([['site.yml / publish', true]]);
    const [push] = holders;
    expect(entriesOf(push, 'env').DEPLOY_KEY).toBe(`\${{ secrets.APP_DEPLOY_KEY }}`);
    // Nor any other secret, by whatever name or form: the job's other steps are given none.
    const given = jobSteps(push.job).filter((step) => /\$\{\{[^}]*\bsecrets\b/.test(step.text));
    expect(given).toEqual([push]);
    expect(calls(push, 'pnpm') || calls(push, 'node')).toBe(false);
    // The install, the build and the catalog, and publish-assets, are in the job before it.
    const before = jobSteps(push.job).slice(0, -1);
    expect(before.filter((step) => calls(step, 'pnpm')).length).toBeGreaterThanOrEqual(3);
    expect(before.some((step) => calls(step, 'node'))).toBe(true);
  });

  it('pushes the site over SSH to GitHub alone, by the host key GitHub publishes', () => {
    const script = scriptOf(holders[0]);
    expect(script).toMatch(
      new RegExp(` push git@github\\.com:${PAGES.replace(/\./g, '\\.')}\\.git HEAD:main$`, 'm'),
    );
    expect(script).toContain('-o StrictHostKeyChecking=yes');
    expect(script).toContain('-o UserKnownHostsFile=');
    expect(script).not.toMatch(/StrictHostKeyChecking=(?!yes\b)/);
    expect(script).not.toContain('ssh-keyscan');
    // Every host key written is github.com's. GitHub publishes the SHA-256 of each of its keys
    // ("GitHub's SSH key fingerprints"), and that of its Ed25519 key is this one.
    const hosts = [...script.matchAll(/([^\s'"]+) (ssh-\S+|ecdsa-\S+) (AAAA[\w+/=]+)/g)];
    expect(hosts.map(([, host, type]) => [host, type])).toEqual([['github.com', 'ssh-ed25519']]);
    const fingerprint = createHash('sha256')
      .update(Buffer.from(hosts[0][3], 'base64'))
      .digest('base64')
      .replace(/=+$/, '');
    expect(fingerprint).toBe('+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU');
  });
});

describe("the App's token", () => {
  // What each job writes as the App, and no more: the push of what it made and, where it has one,
  // its pull request. The Worker asks for the same two (`installationToken`, github-app.ts).
  const NEEDS: Record<string, Record<string, string>> = {
    'library-edit.yml / apply': { contents: 'write', 'pull-requests': 'write' },
    'release-please.yml / release-please': { contents: 'write', 'pull-requests': 'write' },
    'site.yml / community-cleanup': { contents: 'write' },
  };
  const minted = STEPS.filter((step) => actionOf(step) === 'actions/create-github-app-token');

  it('states the permissions its job needs, wherever it is made', () => {
    const stated = Object.fromEntries(
      minted.map((step) => [
        step.job,
        Object.fromEntries(
          Object.entries(entriesOf(step, 'with'))
            .filter(([name]) => name.startsWith('permission-'))
            .map(([name, level]) => [name.slice('permission-'.length), level]),
        ),
      ]),
    );
    expect(minted).toHaveLength(Object.keys(NEEDS).length);
    expect(stated).toEqual(NEEDS);
  });

  it('is for this repository alone, which is the action’s own default', () => {
    for (const step of minted) {
      const inputs = entriesOf(step, 'with');
      expect(inputs, step.job).not.toHaveProperty('owner');
      expect(inputs, step.job).not.toHaveProperty('repositories');
      expect(step.text, step.job).not.toMatch(/^\s*(?:owner|repositories)\s*:/m);
    }
  });
});

describe('git, where a credential follows an install', () => {
  // A job that ran `pnpm` ran code the repository did not write, beside its checkouts. A later step
  // that holds a credential calls git with hooks off, every time: `-c` on the command line is read
  // after every configuration file, so no hook a checkout gained by then runs.
  const exposed = JOBS.flatMap((job) => {
    const steps = jobSteps(job);
    const install = steps.findIndex((step) => calls(step, 'pnpm'));
    return install < 0
      ? []
      : steps.slice(install + 1).filter((step) => holdsCredential(step) && calls(step, 'git'));
  });

  it('runs no hook', () => {
    // The three pushes: an applied Library request, the site, the community layouts moved out.
    expect(exposed.map((step) => step.job)).toEqual([
      'library-edit.yml / apply',
      'site.yml / publish',
      'site.yml / community-cleanup',
    ]);
    for (const step of exposed) {
      const script = scriptOf(step);
      const gits = [...script.matchAll(COMMAND('git'))];
      expect(gits.length, step.job).toBeGreaterThanOrEqual(3);
      for (const { index } of gits) {
        expect(
          script.slice(index, index + 'git -c core.hooksPath=/dev/null '.length),
          step.job,
        ).toBe('git -c core.hooksPath=/dev/null ');
      }
      expect(script, step.job).toMatch(/ push /);
    }
  });
});
