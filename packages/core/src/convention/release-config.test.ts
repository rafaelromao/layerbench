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

// The `package.json` of every package of the workspace in `tree`, as `extra-files` names one. A
// directory that holds none is not a package: a tool's own folder or an empty one, which one machine
// may have and CI not.
const packageFiles = (tree: string) =>
  ['packages', 'apps'].flatMap((dir) =>
    readdirSync(join(tree, dir), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => `${dir}/${e.name}/package.json`)
      .filter((path) => existsSync(join(tree, path))),
  );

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
  it('is a directory under packages or apps that holds a package.json', () => {
    const tree = mkdtempSync(join(tmpdir(), 'release-config-'));
    try {
      // Two packages, a tool's empty folder and a folder of notes: the last two are no packages.
      // The packages have names the repository lacks, so it is this tree that is read.
      for (const path of ['apps/site', 'apps/.claude', 'packages/lib', 'packages/notes']) {
        mkdirSync(join(tree, path), { recursive: true });
      }
      writeFileSync(join(tree, 'apps/site/package.json'), '{}');
      writeFileSync(join(tree, 'packages/lib/package.json'), '{}');
      writeFileSync(join(tree, 'packages/notes/README.md'), '');
      expect(packageFiles(tree).sort()).toEqual([
        'apps/site/package.json',
        'packages/lib/package.json',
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
    // The release pull request's title is `chore(main): release X.Y.Z`, which `pr-title.ts` accepts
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
