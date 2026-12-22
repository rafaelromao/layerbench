import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseYaml } from '../import/yaml.js';
import { pullTitleProblems } from './pr-title.js';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const WORKFLOWS = `${ROOT}.github/workflows`;
// This is the starting tree copied to `layerbench-data` (`README.md` → Community layouts).
const COMMUNITY_WORKFLOW = `${ROOT}data-branch/.github/workflows/community-index.yml`;
const EXPECTED_WORKFLOWS = [
  'ci.yml',
  'claude.yml',
  'corpora.yml',
  'layouts.yml',
  'library-edit.yml',
  'pages.yml',
  'pr-title.yml',
  'release-please.yml',
  'site.yml',
  'staging.yml',
];

function actionsIn(workflow: string) {
  return [...workflow.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)(?:\s+#\s*(.*))?\s*$/gm)].map(
    ([line, reference, comment]) => ({ line, reference, comment: comment ?? '' }),
  );
}

describe('the workflow action pins', () => {
  it('covers every main workflow and the community branch starting workflow', () => {
    const actual = readdirSync(WORKFLOWS)
      .filter((name) => /\.ya?ml$/.test(name))
      .sort();

    expect(actual).toEqual(EXPECTED_WORKFLOWS);
    expect(readFileSync(COMMUNITY_WORKFLOW, 'utf8')).toContain('name: community index');
    for (const path of [
      ...EXPECTED_WORKFLOWS.map((name) => `${WORKFLOWS}/${name}`),
      COMMUNITY_WORKFLOW,
    ]) {
      expect(actionsIn(readFileSync(path, 'utf8')).length, path).toBeGreaterThan(0);
    }
  });

  it('pins every action to a full commit and names its version beside the use', () => {
    const files = [...EXPECTED_WORKFLOWS.map((name) => `${WORKFLOWS}/${name}`), COMMUNITY_WORKFLOW];
    // A workflow of this repository, called by its path, is pinned by the commit that calls it.
    const pins = files
      .flatMap((path) => actionsIn(readFileSync(path, 'utf8')))
      .filter(({ reference }) => !reference.startsWith('./'));

    expect(pins.length).toBeGreaterThan(0);
    for (const { line, reference, comment } of pins) {
      expect(reference, line).toMatch(/^[^@]+@[a-f0-9]{40}$/);
      expect(comment, line).toMatch(/\bv\d+(?:\.\d+){1,2}\b/);
    }
  });

  it('uses one version and commit for each GitHub-owned action', () => {
    const files = [...EXPECTED_WORKFLOWS.map((name) => `${WORKFLOWS}/${name}`), COMMUNITY_WORKFLOW];
    // A workflow of this repository, called by its path, is pinned by the commit that calls it.
    const pins = files
      .flatMap((path) => actionsIn(readFileSync(path, 'utf8')))
      .filter(({ reference }) => !reference.startsWith('./'));
    const githubActions = new Map<string, Set<string>>();

    for (const { reference, comment } of pins) {
      const action = reference.split('@')[0];
      if (!action.startsWith('actions/')) continue;
      const versions = githubActions.get(action) ?? new Set<string>();
      versions.add(`${reference} ${comment.match(/\bv\d+(?:\.\d+){1,2}\b/)?.[0]}`);
      githubActions.set(action, versions);
    }

    for (const [action, versions] of githubActions) {
      expect([...versions], action).toHaveLength(1);
    }
  });
});

// `.github/dependabot.yml`: Dependabot keeps these pins up to date (CONTRIBUTING.md, Updating GitHub
// Actions pins).
interface Update {
  'package-ecosystem': string;
  directories: string[];
  schedule?: { interval?: string };
  groups?: Record<string, { patterns?: string[]; 'group-by'?: string }>;
  'commit-message'?: { prefix?: string; include?: string };
}

/**
 * The folder Dependabot reads for a `github-actions` directory: `/` stands for `.github/workflows`,
 * any other for itself (dependabot-core, `github_actions/lib/dependabot/github_actions/
 * file_fetcher.rb`, `workflow_files`).
 */
const readFrom = (directory: string) =>
  directory === '/' ? '.github/workflows' : directory.replace(/^\//, '');

describe("the pins' updates", () => {
  const config = parseYaml(readFileSync(`${ROOT}.github/dependabot.yml`, 'utf8')) as {
    version: number;
    updates: Update[];
  };
  const [update] = config.updates;

  it('are for the actions alone, in every folder of workflows this test reads', () => {
    expect(config.version).toBe(2);
    expect(config.updates.map((u) => u['package-ecosystem'])).toEqual(['github-actions']);
    expect(update.directories.map(readFrom)).toEqual(
      [WORKFLOWS, dirname(COMMUNITY_WORKFLOW)].map((folder) => relative(ROOT, folder)),
    );
    expect(update.schedule?.interval).toBe('weekly');
    // No other setting, as one that ignores or limits updates would leave pins behind.
    expect(Object.keys(update).sort()).toEqual([
      'commit-message',
      'directories',
      'groups',
      'package-ecosystem',
      'schedule',
    ]);
  });

  it('change an action in every folder in one pull request, as the test above needs', () => {
    expect(Object.values(update.groups ?? {})).toEqual([
      { patterns: ['*'], 'group-by': 'dependency-name' },
    ]);
  });

  it('are titled as the pr-title check accepts, for every action pinned here', () => {
    // The prefix as Dependabot joins it (`common/lib/dependabot/pull_request_creator/
    // pr_name_prefixer.rb`): the scope when asked for, a colon after a letter, a digit, `)` or `]`,
    // and a space.
    const { prefix = '', include } = update['commit-message'] ?? {};
    let joined = include === 'scope' ? `${prefix}(deps)` : prefix;
    if (/[A-Za-z0-9)\]]$/.test(joined)) joined += ':';
    if (!joined.endsWith(' ')) joined += ' ';
    const [group] = Object.keys(update.groups ?? {});
    const actions = new Set(
      [...EXPECTED_WORKFLOWS.map((name) => `${WORKFLOWS}/${name}`), COMMUNITY_WORKFLOW]
        .flatMap((path) => actionsIn(readFileSync(path, 'utf8')))
        .filter(({ reference }) => !reference.startsWith('./'))
        .map(({ reference }) => reference.split('@')[0]),
    );

    expect(actions.size).toBeGreaterThan(0);
    for (const action of actions) {
      // A group by dependency name is titled by `dependency_name_group_pr_name`
      // (`pull_request_creator/message_builder.rb`); the documentation's own example reads
      // "Bump lodash in monorepo-dependencies group". An update that fixes a known vulnerability
      // has `[security] ` after the prefix.
      for (const title of [
        `bump ${action} across ${update.directories.length} directories`,
        ...update.directories.map((directory) => `bump ${action} in ${directory}`),
        `bump ${action} in ${group} group`,
      ].flatMap((form) => [`${joined}${form}`, `${joined}[security] ${form}`])) {
        expect(title).toMatch(/^chore\(deps\): /);
        expect(pullTitleProblems(title), title).toEqual([]);
      }
    }
  });
});
