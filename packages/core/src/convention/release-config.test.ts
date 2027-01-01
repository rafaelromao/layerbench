import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PULL_SCOPES, PULL_TYPES } from './pr-title.js';

// The title convention, Release Please's changelog sections, the contributor tables and package
// versions are checked together here. GitHub API categories are checked in release-notes.test.ts.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8');
const json = (path: string) => JSON.parse(read(path)) as Record<string, unknown>;

interface Package {
  'release-type': string;
  'include-component-in-tag': boolean;
  'changelog-type'?: string;
  'bump-minor-pre-major'?: boolean;
  'release-as'?: string;
  'changelog-sections': { type: string; section: string; hidden?: boolean }[];
  'extra-files': { type: string; path: string; jsonpath: string }[];
}
const config = json('release-please-config.json') as {
  'bootstrap-sha': string;
  packages: Record<string, Package>;
};
const manifest = json('.release-please-manifest.json') as Record<string, string>;

// The entries of the `packages` list of `pnpm-workspace.yaml` in `tree`, and of no other list the
// file has.
const workspaceEntries = (tree: string) => {
  const lines = readFileSync(join(tree, 'pnpm-workspace.yaml'), 'utf8').split('\n');
  const start = lines.indexOf('packages:');
  if (start < 0) throw new Error('pnpm-workspace.yaml has no packages list');
  const entries: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const entry = /^\s+-\s+['"]?([^'"\s]+)['"]?\s*$/.exec(line);
    if (!entry) break;
    entries.push(entry[1]);
  }
  return entries;
};

// The `package.json` of every package of the workspace in `tree`, as `extra-files` names one: each
// directory the workspace names, `dir/*` naming those in `dir`. A directory that holds none is not
// a package: a tool's own folder or an empty one, which one machine may have and CI not.
const packageFiles = (tree: string) =>
  workspaceEntries(tree).flatMap((entry) => {
    const dirs = entry.endsWith('/*')
      ? readdirSync(join(tree, entry.slice(0, -2)), { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => `${entry.slice(0, -2)}/${e.name}`)
      : [entry];
    return dirs.map((dir) => `${dir}/package.json`).filter((path) => existsSync(join(tree, path)));
  });

// The first column of the table headed `| <header> |`: each row's word, or the whole row where it
// names none, so a row of another shape shows as itself.
const firstColumn = (doc: string, header: string) => {
  const lines = doc.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`| ${header} |`));
  const words: string[] = [];
  for (let i = at + 2; at >= 0 && i < lines.length && lines[i].startsWith('|'); i++) {
    words.push(/^\| `([^`]+)` \|/.exec(lines[i])?.[1] ?? lines[i]);
  }
  return words;
};

describe('a package of the workspace', () => {
  it('is a directory pnpm-workspace.yaml names that holds a package.json', () => {
    const tree = mkdtempSync(join(tmpdir(), 'release-config-'));
    try {
      // Three packages, two under a folder the workspace names with `/*` and one it names whole; a
      // tool's empty folder and a folder of notes, which are no packages; and a folder that holds a
      // package.json in a list of the file other than the workspace's, which is not one either. The
      // names are ones the repository lacks, so it is this tree that is read.
      for (const path of [
        'apps/site',
        'apps/.claude',
        'packages/lib',
        'packages/notes',
        'tools',
        'extras',
      ]) {
        mkdirSync(join(tree, path), { recursive: true });
      }
      writeFileSync(
        join(tree, 'pnpm-workspace.yaml'),
        [
          'packages:',
          '  - packages/*',
          '  - apps/*',
          '  - tools',
          'allowBuilds:',
          '  esbuild: true',
          'minimumReleaseAgeExclude:',
          "  - 'extras'",
          '',
        ].join('\n'),
      );
      writeFileSync(join(tree, 'apps/site/package.json'), '{}');
      writeFileSync(join(tree, 'packages/lib/package.json'), '{}');
      writeFileSync(join(tree, 'packages/notes/README.md'), '');
      writeFileSync(join(tree, 'tools/package.json'), '{}');
      writeFileSync(join(tree, 'extras/package.json'), '{}');
      expect(packageFiles(tree).sort()).toEqual([
        'apps/site/package.json',
        'packages/lib/package.json',
        'tools/package.json',
      ]);
    } finally {
      rmSync(tree, { recursive: true, force: true });
    }
  });
});

describe('the convention and Release Please', () => {
  const root = config.packages['.'];

  it('is one package: the whole repository has one version', () => {
    expect(Object.keys(config.packages)).toEqual(['.']);
    expect(Object.keys(manifest)).toEqual(['.']);
    expect(root['release-type']).toBe('node');
    // The release pull request's title is `chore(develop): release X.Y.Z`, which `pr-title.ts` accepts
    // as it is; a component in it would change it.
    expect(root['include-component-in-tag']).toBe(false);
    expect(config['bootstrap-sha']).toMatch(/^[0-9a-f]{40}$/);
  });

  it('lists in the changelog exactly the types a title may have', () => {
    const types = root['changelog-sections'].map((s) => s.type);
    expect([...types].sort()).toEqual([...PULL_TYPES].sort());
  });

  it('lists a feature, a fix, a performance gain and a revert, and hides the rest', () => {
    const shown = root['changelog-sections'].filter((s) => !s.hidden).map((s) => s.type);
    expect(shown.sort()).toEqual(['feat', 'fix', 'perf', 'revert']);
  });

  it('uses GitHub release notes and permits Release Please to advance the manifest version', () => {
    expect(root['changelog-type']).toBe('github');
    expect(root['release-as']).toBeUndefined();
    expect(root['bump-minor-pre-major']).toBe(true);
    expect(manifest['.']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("gives every type and every scope a row in CONTRIBUTING.md's tables", () => {
    const doc = read('CONTRIBUTING.md');
    for (const word of [...PULL_TYPES, ...PULL_SCOPES]) {
      expect(doc, `CONTRIBUTING.md has no table row for \`${word}\``).toContain(`| \`${word}\` |`);
    }
  });

  it('has a row in those tables for no type or scope a title may not have', () => {
    const doc = read('CONTRIBUTING.md');
    expect(firstColumn(doc, 'Type').sort()).toEqual([...PULL_TYPES].sort());
    expect(firstColumn(doc, 'Scope').sort()).toEqual([...PULL_SCOPES].sort());
  });

  it('sets the version of every package, and each is at the manifest', () => {
    const set = root['extra-files'].map((f) => f.path);
    expect([...set].sort()).toEqual(packageFiles(ROOT).sort());
    for (const file of root['extra-files']) expect(file.jsonpath).toBe('$.version');
    for (const path of ['package.json', ...set]) {
      expect(json(path).version, `${path} is not at the manifest's version`).toBe(manifest['.']);
    }
  });
});
