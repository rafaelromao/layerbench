import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { corporaRoot, fixturePath, goldenPath, nearestPackage } from './paths.js';

describe('nearestPackage', () => {
  const tree = mkdtempSync(join(tmpdir(), 'nearest-package-'));
  const pkg = join(tree, 'pkg');
  mkdirSync(join(pkg, 'src', 'golden'), { recursive: true });
  mkdirSync(join(pkg, 'dist'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), '{}');
  mkdirSync(join(tree, 'loose', 'a'), { recursive: true });
  afterAll(() => rmSync(tree, { recursive: true, force: true }));

  it('finds the same folder from a module in the source and from a bundle in dist/', () => {
    const expected = pathToFileURL(`${pkg}/`).href;
    expect(nearestPackage(pathToFileURL(join(pkg, 'src', 'golden', 'paths.ts'))).href).toBe(
      expected,
    );
    expect(nearestPackage(pathToFileURL(join(pkg, 'dist', 'goldens.mjs'))).href).toBe(expected);
    expect(nearestPackage(pathToFileURL(join(pkg, 'index.ts'))).href).toBe(expected);
  });

  it('names the module when no folder above it has a package.json', () => {
    const from = join(tree, 'loose', 'a', 'x.mjs');
    expect(() => nearestPackage(pathToFileURL(from))).toThrow(from);
  });
});

describe('the paths of the golden reports, fixtures and served corpora', () => {
  // As this package lays them out, from `src/golden/`: the same paths a bundle in `dist/` finds.
  const fromHere = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

  it('are folders of this package, and the web app’s corpora beside it', () => {
    expect(goldenPath('layouts/qwerty.json')).toBe(fromHere('../../golden/layouts/qwerty.json'));
    expect(goldenPath('.')).toBe(fromHere('../../golden/.'));
    expect(fixturePath('fixture_en.txt')).toBe(fromHere('../../fixtures/fixture_en.txt'));
    expect(corporaRoot()).toBe(fromHere('../../../../apps/web/public/corpora'));
  });
});
