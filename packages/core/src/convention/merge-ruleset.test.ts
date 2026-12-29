import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseYaml } from '../import/yaml.js';

// A merge into develop is a squash that takes the pull request's title, once the title's check and
// CI's build and tests have passed, and main moves by a release alone. The repository's rulesets hold
// both; `.github/rulesets` has what each is made from, as CONTRIBUTING.md (Merging) says, and these
// keep the files what that section asks.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8');

interface Rule {
  type: string;
  parameters?: Record<string, unknown>;
}
const rulesetOf = (name: string) =>
  JSON.parse(read(`.github/rulesets/${name}.json`)) as Record<string, unknown> & { rules: Rule[] };
const NAMES = ['default', 'develop', 'main'];
const ruleset = rulesetOf('develop');
const rule = (type: string) => ruleset.rules.find((r) => r.type === type)?.parameters;

interface Job {
  name?: string;
  if?: string;
  needs?: string | string[];
  uses?: string;
  strategy?: { matrix?: Record<string, string[]> };
}
interface Workflow {
  on: { pull_request?: Record<string, string[]> | null };
  jobs: Record<string, Job>;
}
const workflow = (file: string) => parseYaml(read(`.github/workflows/${file}`)) as Workflow;
const PR_TITLE = workflow('pr-title.yml');
const CI = workflow('ci.yml');

/** The jobs of a workflow that run whenever it starts: a condition keeps `e2e` to some requests. */
const unconditional = ({ jobs }: Workflow) =>
  Object.entries(jobs).filter(([, job]) => job.if === undefined);

/** The check runs a job reports: its name, or its id, once for each value of its matrix. */
function checksOf([id, { name = id, uses, strategy }]: [string, Job]): string[] {
  if (uses) throw new Error(`${id} calls a workflow, whose jobs report the checks`);
  let names = [name];
  for (const [key, values] of Object.entries(strategy?.matrix ?? {})) {
    const value = `\${{ matrix.${key} }}`;
    // GitHub adds to a name what it does not spell out, and `include` and `exclude` are no values.
    if (!name.includes(value)) throw new Error(`the name of ${id} does not say ${value}`);
    names = names.flatMap((each) => values.map((v) => each.replace(value, v)));
  }
  return names;
}
const REQUIRED = [PR_TITLE, CI].flatMap((from) => unconditional(from).flatMap(checksOf));

const branches = (include: string[]) => ({ ref_name: { include, exclude: [] } });

describe('the rulesets', () => {
  it('are these three, each in force and a body the API takes', () => {
    expect(readdirSync(`${ROOT}.github/rulesets`).sort()).toEqual(NAMES.map((n) => `${n}.json`));
    for (const name of NAMES) {
      const each = rulesetOf(name);
      expect(each.name).toBe(name);
      expect(each.target, name).toBe('branch');
      expect(each.enforcement, name).toBe('active');
      // What GitHub's export adds and a request to create or replace a ruleset does not take.
      for (const key of ['id', 'source', 'source_type', 'node_id']) {
        expect(each, `${key} is the export's, not the request's`).not.toHaveProperty(key);
      }
    }
  });

  it('keep main and develop from being deleted or rewritten, by anyone', () => {
    // Apart from the others, so the key that may move main is not exempt from this.
    const { conditions, bypass_actors, rules } = rulesetOf('default');
    expect(conditions).toEqual(branches(['refs/heads/main', 'refs/heads/develop']));
    expect(bypass_actors).toEqual([]);
    expect(rules).toEqual([{ type: 'deletion' }, { type: 'non_fast_forward' }]);
  });

  it("let only a deploy key move main, which the release's promotion pushes with", () => {
    // Not the GitHub App: the sign-in Worker holds its key.
    const { conditions, bypass_actors, rules } = rulesetOf('main');
    expect(conditions).toEqual(branches(['refs/heads/main']));
    expect(bypass_actors).toEqual([
      { actor_id: null, actor_type: 'DeployKey', bypass_mode: 'always' },
    ]);
    expect(rules).toEqual([
      { type: 'update', parameters: { update_allows_fetch_and_merge: false } },
    ]);
  });
});

describe("develop's ruleset", () => {
  it('holds every change to develop, with no one exempt', () => {
    expect(ruleset.conditions).toEqual(branches(['refs/heads/develop']));
    expect(ruleset.bypass_actors).toEqual([]);
    expect(ruleset.rules.map(({ type }) => type)).toEqual([
      'pull_request',
      'required_status_checks',
    ]);
  });

  it('merges a pull request by a squash only, which needs no approval', () => {
    // The owner is the only maintainer, and GitHub never counts an author's approval of their own
    // pull request: an approval asked for would stop every merge.
    expect(rule('pull_request')).toEqual({
      allowed_merge_methods: ['squash'],
      required_approving_review_count: 0,
      dismiss_stale_reviews_on_push: false,
      require_code_owner_review: false,
      require_extra_approval_for_unattributed_changes: false,
      require_last_push_approval: false,
      required_review_thread_resolution: false,
      required_reviewers: [],
    });
  });

  it('needs every check to pass that each pull request reports, by the names of their jobs', () => {
    // A check run is named by its job: develop would wait for one whose job was renamed or taken out,
    // which never comes, and no pull request could merge.
    // 15368 is GitHub Actions: a check of that name from another app does not count. Not strict: if
    // it were, each merge would leave every other open pull request to catch up and run CI again.
    expect(rule('required_status_checks')).toEqual({
      required_status_checks: REQUIRED.map((context) => ({ context, integration_id: 15368 })),
      strict_required_status_checks_policy: false,
      do_not_enforce_on_create: false,
    });
  });

  it('needs no check that a pull request could go without, or pass by skipping it', () => {
    // One never reported stops the merge: ci has no filter, by path or by branch, and pr-title only
    // the branch the ruleset is for. `edited` is what a corrected title starts.
    expect(CI.on.pull_request).toBeNull();
    expect(PR_TITLE.on.pull_request).toEqual({
      branches: ['develop'],
      types: ['opened', 'edited', 'synchronize', 'reopened'],
    });
    // GitHub takes a skipped check for a passed one, and skips a job when one it needs fails.
    for (const [id, { needs }] of [PR_TITLE, CI].flatMap(unconditional)) {
      expect(needs, `${id} waits for another job`).toBeUndefined();
    }
  });
});

describe('CONTRIBUTING.md on merging', () => {
  const unwrapped = (path: string) => read(path).replace(/\s+/g, ' ');
  const doc = unwrapped('CONTRIBUTING.md');

  it('says what the rulesets hold, and how they are made from their files', () => {
    for (const name of NAMES) expect(doc).toContain(`\`${name}.json\``);
    expect(doc).toContain('requires `pr-title / title`');
    expect(doc).toContain('merged by a squash only');
    const names = REQUIRED.map((context) => `\`${context}\``);
    expect(doc).toContain(
      `the check runs named ${names.slice(0, -1).join(', ')} and ${names.at(-1)}, from GitHub Actions`,
    );
    expect(doc).toContain('No ruleset requires `e2e`');
    expect(unwrapped('AGENTS.md')).toContain(
      "`develop`'s ruleset (`.github/rulesets/develop.json`) merges nothing until it passes, with CI's build and tests, by a squash only,",
    );
    expect(unwrapped('README.md')).toContain(
      "merges only once it and CI's build and tests have passed, by a squash",
    );
    expect(doc).not.toMatch(/nothing requires the check/i);
    expect(doc).toContain(
      `for name in ${NAMES.join(' ')}; do id=$(gh api repos/{owner}/{repo}/rulesets --jq ".[] | select(.name == \\"$name\\") | .id") if [ -n "$id" ]; then gh api -X PUT "repos/{owner}/{repo}/rulesets/$id" --input ".github/rulesets/$name.json" else gh api -X POST repos/{owner}/{repo}/rulesets --input ".github/rulesets/$name.json" fi done`,
    );
  });

  it("says a squash takes just the pull request's title, and how that is set", () => {
    expect(doc).toContain(
      'gh api -X PATCH repos/{owner}/{repo} -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK',
    );
    expect(doc).toContain('Release Please reads a body too');
    expect(doc).toContain('a line of the description that reads as `fix: …`');
    expect(doc).toContain('a `BREAKING CHANGE:` footer');
    expect(doc).toContain('Merge commits and rebase merges stay on for the repository');
    expect(doc).toContain('pull requests into `layerbench-data`');
    expect(doc).not.toMatch(/choose the one that uses/);
  });
});
