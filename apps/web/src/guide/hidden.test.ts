import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * From the working directory, as the landing page's test reads it: a jsdom module has an http
 * URL.
 */
const root = (rel: string) => resolve(process.cwd(), '../..', rel);
const guide = readdirSync(root('docs/guide')).filter((f) => f.endsWith('.md'));

/**
 * What only the Library's maintainers can do in the app, deleting a layout from it and bundling one
 * into it, is shown to nobody else, and the pages people read say nothing of it: the guide, the
 * README, the landing page, the glossary and the agents' notes.
 */
const READ = [
  ...guide.map((f) => `docs/guide/${f}`),
  'README.md',
  'GLOSSARY.md',
  'AGENTS.md',
  'docs/site/index.html',
];

/**
 * The Bundle action: its button, the word alone with a capital; bundling a layout, or anything with
 * the app or into the Library, in one paragraph; the title and the branch of its pull request. A
 * layout that is bundled already is anyone's to speak of, and so is what a page or a program
 * bundles.
 */
const BUNDLING = [
  /\bBundle\b/,
  /\bbundl(e|es|ing)\s+(an?|any|the|this|your)\s+([\w-]+\s+){0,3}layouts?\b/i,
  /\bbundl(e|es|ing)\b([^.\n]|\n(?!\n))*\b(into\s+the\s+Library|with\s+the\s+app)\b/i,
  /\(library\): bundle\b/,
  /\/bundle\//,
];
const saysBundling = (text: string) => BUNDLING.some((said) => said.test(text));

describe("the maintainers' tools, in what people read", () => {
  it.each(READ)('%s says nothing of bundling or of deleting from the Library', (path) => {
    const text = readFileSync(root(path), 'utf8');
    for (const said of BUNDLING) expect(text).not.toMatch(said);
    expect(text).not.toMatch(/delet\w*[^.\n]*from the Library/i);
    expect(text).not.toMatch(/\/api\/auth\/maintain|`maintain`|maintainLibrary/);
  });

  it.each([
    'Press **Bundle** on its card.',
    'The maintainer bundles a community layout with the app.',
    'Maintainers can bundle a community layout.',
    'Bundling a layout opens a pull request.',
    'A maintainer bundles Night owl\nwith the app.',
    'It is titled `feat(library): bundle my-layout`.',
    'The branch is `library/you/bundle/my-layout`.',
  ])('would find the action in: %s', (text) => {
    expect(saysBundling(text)).toBe(true);
  });

  it.each([
    'A bundled layout is its author’s design.',
    '### Bundled with the app',
    'Its Library bundles cyanophage’s layout.',
    'LayerBench does not bundle the playground’s code.',
    'A page asks for the bundles it was built with.',
    '**Promote** makes a Custom layout of a variant.',
  ])('lets anyone say: %s', (text) => {
    expect(saysBundling(text)).toBe(false);
  });

  it('reads the guide, every page of it', () => {
    expect(guide.length).toBeGreaterThan(3);
  });
});
