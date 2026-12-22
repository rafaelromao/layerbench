import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Comments and documents point at a section of a README or of CONTRIBUTING.md by its heading, after
// an arrow, and documents at a script by its name. Renaming a heading or a script changes none of
// them, so this reads them all and names the ones that lead nowhere.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
/** What git lists, without what others wrote (the corpora, the vendored skills) or a release. */
const listed = (...args: string[]) =>
  execFileSync(
    'git',
    [...args, ':!packages/corpora/raw', ':!apps/web/public', ':!.agents', ':!CHANGELOG.md'],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);

const FENCED = /^ *```[\s\S]*?^ *```/gm;
const headingsOf = (document: string) =>
  Array.from(
    read(document)
      .replace(FENCED, '')
      .matchAll(/^#{1,6} (.+)$/gm),
    ([, text]) => text,
  );

/** The documents of that name, from a folder and those above it: `worker/` has a README too. */
function documentsNamed(name: string, folder: string): string[] {
  const here = join(folder, name);
  return [
    ...(existsSync(join(ROOT, here)) ? [here] : []),
    ...(folder === '.' ? [] : documentsNamed(name, dirname(folder))),
  ];
}

/** Whether the words start with a heading, and with another after each further arrow. */
function leads(words: string, headings: string[]): boolean {
  return headings.some((heading) => {
    const rest = words.slice(heading.length);
    if (!words.startsWith(heading) || /^\w/.test(rest)) return false;
    return !rest.startsWith(' → ') || leads(rest.slice(3), headings);
  });
}

describe('a pointer into a README or CONTRIBUTING.md', () => {
  it('names a heading the document has', () => {
    const pointers = listed('grep', '-lzI', '→', '--').flatMap((file) => {
      // The lines joined, without what a comment starts each with.
      const text = read(file).replace(/\n[ \t]*(?:\/\/|[*#>])?[ \t]*/g, ' ');
      return [...text.matchAll(/([\w./-]*\b(?:README|CONTRIBUTING))(?:\.md)?[`)]* → /g)].map(
        (m) => ({
          file,
          name: `${m[1]}.md`,
          words: text.slice(m.index + m[0].length),
        }),
      );
    });
    expect(pointers.length).toBeGreaterThan(20);
    const lost = pointers.filter(
      ({ file, name, words }) =>
        !documentsNamed(name, dirname(file)).some((path) => leads(words, headingsOf(path))),
    );
    expect(lost.map((p) => `${p.file}: ${p.name} → ${p.words.slice(0, 40)}`)).toEqual([]);
  });
});

/** The commands of pnpm's own that a document may name; any other is a script. */
const PNPM = 'add audit dlx exec install list outdated remove store update why'.split(' ');

describe('a script', () => {
  const manifests = new Map(
    listed('ls-files', '-z', '--', '*package.json').map((path) => {
      const { name, scripts = {} } = JSON.parse(read(path));
      return [name as string, scripts as Record<string, string>];
    }),
  );
  /** The scripts that a text calls and no package has: the root's, or that of the one filtered. */
  const missing = (text: string) =>
    [...text.matchAll(/\bpnpm(?:\s+--filter (\S+))?\s+(?:run )?([a-z][\w:-]*)/g)]
      .filter(
        ([, filter = 'layerbench', name]) => !PNPM.includes(name) && !manifests.get(filter)?.[name],
      )
      .map(([command]) => command);

  it('that a document names after pnpm exists, unless pnpm has a command of that name', () => {
    const code = listed('ls-files', '-z', '--', '*.md').flatMap((file) =>
      // What is written as code: a block, or words between backticks.
      (read(file).match(/^ *```[\s\S]*?^ *```|`[^`]+`/gm) ?? []).map((text) => ({ file, text })),
    );
    expect(code.filter(({ text }) => text.includes('pnpm')).length).toBeGreaterThan(20);
    const lost = code.flatMap(({ file, text }) => missing(text).map((name) => `${file}: ${name}`));
    expect(lost, "a script no package has, or a command of pnpm's to add to PNPM").toEqual([]);
  });

  it('of a package that a script of the root forwards to exists', () => {
    expect(Object.values(manifests.get('layerbench') ?? {}).flatMap(missing)).toEqual([]);
  });
});
