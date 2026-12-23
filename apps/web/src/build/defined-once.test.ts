import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, sourceFiles } from '../test/module-graph.js';

/**
 * What links people hold, stored documents and the Workers' configuration depend on is spelled in
 * one module of the app and the Workers, which the rest import. Core imports nothing from outside
 * itself, so what it needs of them it spells again: those modules are listed here, and
 * `contract/deployment.test.ts` holds the addresses among them to the app's. What a thrown value
 * reads as is core's, which the app and the Workers import. Tests, their helpers and the rehearsals
 * (`*.mjs`) write the values out, as they pin them.
 *
 * A spelling is looked for in a string, a template and a regular expression, where `/` and `.` are
 * escaped, and across a line's end, where the formatter breaks it.
 */
const PLACES = [
  'apps/web/src',
  'apps/web/scripts',
  'worker',
  'packages/core/src',
  'packages/core/scripts',
];

const SPELLED: [what: string, spelling: RegExp, where: string[]][] = [
  ['the reference to a custom document', /['"`/^]custom:/, ['apps/web/src/custom/ref.ts']],
  [
    'the reference to a community layout',
    /['"`/^]community:/,
    // `community/ref.ts` makes references with the contract's; core's is of a public address.
    ['apps/web/src/contract/share-contract.ts', 'packages/core/src/convention/public-path.ts'],
  ],
  [
    'the reference to a layout carried whole',
    /['"`/^]inline:/,
    // Core's is a link the generator prints.
    ['apps/web/src/contract/share-contract.ts', 'packages/core/scripts/generate.ts'],
  ],
  [
    'the reference to a draft of this tab',
    /['"`/^]local-draft:/,
    ['apps/web/src/layout-session/local-draft.ts'],
  ],
  [
    "the app's address",
    /layerbench\\?\.github\\?\.io/,
    ['apps/web/src/contract/deployment.ts', 'packages/core/scripts/generate.ts'],
  ],
  [
    "the landing page's address",
    // The same host has a page of Romak's author, which core's layouts link to.
    /rafaelromao\\?\.github\\?\.io(?!\/romak)/,
    ['apps/web/src/contract/deployment.ts'],
  ],
  [
    'the repository',
    /rafaelromao\\?\/layerbench/,
    ['apps/web/src/contract/deployment.ts', 'packages/core/src/rules/references.ts'],
  ],
  [
    'what a thrown value reads as',
    /\b(\w+) instanceof Error\s+\? \1\.message\s+: (?:String\(\1\)|\1\b)/,
    ['packages/core/src/layout/compile.ts'],
  ],
];

/**
 * A module without the comments that start a line, block or not. One that follows code on its line
 * stays, so that nothing but a comment is ever left out.
 */
const code = (path: string) =>
  readFileSync(path, 'utf8')
    .replace(/^\s*\{?\/\*[\s\S]*?\*\//gm, '')
    .replace(/^\s*\/\/.*$/gm, '');

const modules = PLACES.flatMap((place) => sourceFiles(join(REPO, place), /\.tsx?$/))
  .map((path) => ({ path, name: relative(REPO, path) }))
  .filter(({ name }) => !/\.test\.tsx?$/.test(name) && !name.startsWith('apps/web/src/test/'))
  .map(({ path, name }) => ({ name, text: code(path) }));

describe('what more than one module needs', () => {
  it.each(SPELLED)('is spelled only where it is defined: %s', (_what, spelling, where) => {
    const found = modules.filter(({ text }) => spelling.test(text)).map(({ name }) => name);
    expect(found.sort()).toEqual([...where].sort());
  });
});
