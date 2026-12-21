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

/**
 * The `package.json` of every package of the workspace under `root`, as `extra-files` names one. A
 * directory that holds none is not a package: a tool's own folder or an empty one, which one
 * machine may have and CI not.
 */
const packageFiles = (root: string) =>
  ['packages', 'apps'].flatMap((dir) =>
    readdirSync(join(root, dir), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => `${dir}/${e.name}/package.json`)
      .filter((path) => existsSync(join(root, path))),
  );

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

  it('counts a directory as a package only when it holds a package.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'release-config-'));
    try {
      // Two packages, a tool's empty folder and a folder of notes: the last two are no packages.
      for (const path of ['apps/web', 'apps/.claude', 'packages/core', 'packages/notes']) {
        mkdirSync(join(dir, path), { recursive: true });
      }
      writeFileSync(join(dir, 'apps/web/package.json'), '{}');
      writeFileSync(join(dir, 'packages/core/package.json'), '{}');
      writeFileSync(join(dir, 'packages/notes/README.md'), '');
      expect(packageFiles(dir).sort()).toEqual([
        'apps/web/package.json',
        'packages/core/package.json',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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
