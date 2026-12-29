import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as root from './index.js';

/** The package's entries, from its manifest: the module each subpath names. */
const entries: Record<string, string> = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).exports;

/**
 * The entries the root leaves out: corpus preparation, the corpus loader and the tool scripts' time
 * limit run in Node alone, and the words on what a card shows are read by Analyze alone, where all
 * that the root names is in the app's first load.
 */
const APART = ['./prepare', './node', './tooling', './explain'];

/**
 * Every other entry is a part of the root, for a reader that needs that part alone, such as the
 * analysis worker, which reads `./layout`.
 */
const parts = Object.entries(entries).filter(([sub]) => sub !== '.' && !APART.includes(sub));

describe("the package's entries", () => {
  it('are read from its manifest, the root and those it leaves out among them', () => {
    expect(Object.keys(entries)).toEqual(expect.arrayContaining(['.', ...APART]));
    expect(parts.map(([sub]) => sub)).toContain('./layout');
  });

  // By the names a module has at run time: a type is gone by then, so this cannot see one. None
  // differs today: a module an entry and the root both take whole gives both the same types, and
  // of the two they take in part, `keys.ts` and `ops.ts`, each names values alone.
  it.each(parts)('%s names nothing the root does not, each the same', async (_, path) => {
    const part: Record<string, unknown> = await import(new URL(`../${path}`, import.meta.url).href);
    // An entry that names nothing would check nothing.
    expect(Object.keys(part)).not.toEqual([]);
    const all: Record<string, unknown> = root;
    const apart = Object.keys(part).filter((name) => !(name in all) || all[name] !== part[name]);
    expect(apart).toEqual([]);
  });
});
