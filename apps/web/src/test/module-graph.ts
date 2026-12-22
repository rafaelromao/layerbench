import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * The repository, from the web app's directory, where its tests run, as the other source-reading
 * tests do: a jsdom module has an http URL.
 */
export const REPO = resolve(process.cwd(), '../..');
const CORE = resolve(REPO, 'packages/core');
/** Core's entries by subpath, read from its manifest rather than from an installed copy. */
const coreExports: Record<string, string> = JSON.parse(
  readFileSync(join(CORE, 'package.json'), 'utf8'),
).exports;

/** `import … from` or `export … from`, type-only ones marked: it stops at a quote or a `;`. */
const FROM = /^\s*(?:import|export)\s+(type\s+)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]/gm;
/** An import for its effect alone. */
const BARE = /^\s*import\s*['"]([^'"]+)['"]/gm;
/** An `import()`, marked when it stands for a type alone, as `typeof import('…')` does. */
const DYNAMIC = /(\btypeof\s+)?\bimport\s*\(\s*['"]([^'"]+)['"]/g;
/** A worker started from a module beside this one, which a bundler builds and the page loads. */
const WORKER =
  /\bnew\s+(?:Shared)?Worker\s*\(\s*new\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g;

/** Words after which a `/` starts a regular expression, not a division. */
const BEFORE_PATTERN = new Set(
  'return typeof instanceof in of new delete void throw case do else yield await'.split(' '),
);

/**
 * A module's source as its imports are read: its comments, its template literals and every string
 * but a specifier blanked, each of their characters a space but a line's end, so that what one of
 * them holds is not read as an import and every line keeps its place. A specifier is a string after
 * `from` or `import`, or first in `import(` or `URL(`. Regular expressions are passed over whole,
 * so a `/*`, a quote or a backtick in one starts nothing. A scanner, not a parser, as TypeScript 7
 * has no JavaScript API to parse with: a source that ends inside a template literal or a comment,
 * as one it misread would, fails.
 */
export function codeOf(text: string): string {
  const out = text.split('');
  let at = 0;
  const blank = (from: number, to = at) => {
    for (let i = from; i < to; i++) if (out[i] !== '\n') out[i] = ' ';
  };
  /** Past a string, which ends at its quote or, left open, at the line's end; whether it closed. */
  const string = (quote: string) => {
    for (at++; at < text.length && text[at] !== quote && text[at] !== '\n'; at++)
      if (text[at] === '\\') at++;
    if (text[at] !== quote) return false;
    at++;
    return true;
  };
  /** Past a regular expression and its flags: a `/` in a class does not end it. */
  const pattern = () => {
    let inClass = false;
    for (at++; at < text.length && text[at] !== '\n'; at++) {
      const c = text[at];
      if (c === '\\') at++;
      else if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) {
        for (at++; at < text.length && /\w/.test(text[at]); at++);
        return;
      }
    }
  };
  /**
   * Past a template literal, its text blanked and the code of its substitutions read as code: from
   * a backtick or the brace that closes a substitution to the next `${` or backtick.
   */
  const template = () => {
    let textFrom = at;
    for (at++; text[at] !== '`'; at++) {
      if (at >= text.length) throw new Error('ends inside a template literal');
      if (text[at] === '\\') at++;
      else if (text[at] === '$' && text[at + 1] === '{') {
        at += 2;
        blank(textFrom);
        code(true);
        textFrom = at;
      }
    }
    at++;
    blank(textFrom);
  };
  /** Code, to its end or, in a substitution, to the brace that closes it. */
  const code = (substitution: boolean) => {
    let depth = 0;
    /**
     * The last word or sign, and the one before: they tell a regular expression from a division,
     * and a specifier from another string.
     */
    let last = '';
    let before = '';
    const saw = (token: string) => {
      before = last;
      last = token;
    };
    while (at < text.length) {
      const from = at;
      const c = text[at];
      if (c === '/' && text[at + 1] === '/') {
        at = text.indexOf('\n', at);
        if (at < 0) at = text.length;
        blank(from);
      } else if (c === '/' && text[at + 1] === '*') {
        const end = text.indexOf('*/', at + 2);
        if (end < 0) throw new Error('ends inside a comment');
        at = end + 2;
        blank(from);
      } else if (c === "'" || c === '"') {
        const closed = string(c);
        const specifier =
          last === 'from' ||
          last === 'import' ||
          (last === '(' && (before === 'import' || before === 'URL'));
        if (!specifier) blank(from + 1, closed ? at - 1 : at);
        saw(c);
      } else if (c === '`') {
        template();
        saw(c);
      } else if (
        c === '/' &&
        last !== '<' &&
        (BEFORE_PATTERN.has(last) || !/[\w$)\]}'"`]$/.test(last))
      ) {
        pattern();
        saw(c);
      } else if (/[\w$]/.test(c)) {
        while (at < text.length && /[\w$]/.test(text[at])) at++;
        saw(text.slice(from, at));
      } else {
        if (c === '{') depth++;
        else if (c === '}' && depth-- === 0 && substitution) return;
        if (!/\s/.test(c)) saw(c);
        at++;
      }
    }
  };
  code(false);
  return out.join('');
}

/** An import a module's source holds; `erased` when it is of types alone and goes when it runs. */
type Import = { specifier: string; erased: boolean };

function readImports(text: string): Import[] {
  const code = codeOf(text);
  return [
    ...[...code.matchAll(FROM), ...code.matchAll(DYNAMIC)].map((m) => ({
      specifier: m[2],
      erased: m[1] !== undefined,
    })),
    ...[...code.matchAll(BARE), ...code.matchAll(WORKER)].map((m) => ({
      specifier: m[1],
      erased: false,
    })),
  ];
}

/**
 * What a module's source imports, by specifier, re-exports included. With `runtime`, `import type`,
 * `export type` and `typeof import()` are left out, as they are erased; every other import counts,
 * one of types alone included, which `verbatimModuleSyntax` keeps.
 */
export function importsIn(text: string, runtime: boolean): string[] {
  return readImports(text)
    .filter((i) => !(runtime && i.erased))
    .map((i) => i.specifier);
}

/** Each module's imports, read once however many graphs walk it. */
const read = new Map<string, Import[]>();

/** What the module at `path` imports, as `importsIn` reads it; a failure names the module. */
export function importsOf(path: string, runtime: boolean): string[] {
  let imports = read.get(path);
  if (!imports) {
    try {
      imports = readImports(readFileSync(path, 'utf8'));
    } catch (error) {
      throw new Error(`${relative(REPO, path)} ${(error as Error).message}`);
    }
    read.set(path, imports);
  }
  return imports.filter((i) => !(runtime && i.erased)).map((i) => i.specifier);
}

/**
 * The file a specifier names, from the module at `from`, past a query such as `?raw`; a package
 * other than core by its name. A path that names no file, or a subpath core does not export, fails
 * the test, so no import is passed over unread.
 */
export function resolved(from: string, specifier: string): { file: string } | { package: string } {
  if (specifier === '@layerbench/core' || specifier.startsWith('@layerbench/core/')) {
    const subpath = `.${specifier.slice('@layerbench/core'.length)}`;
    if (!Object.hasOwn(coreExports, subpath))
      throw new Error(`${relative(REPO, from)} imports ${specifier}, which core does not export`);
    return { file: resolve(CORE, coreExports[subpath]) };
  }
  if (!specifier.startsWith('.')) return { package: specifier };
  const target = resolve(dirname(from), specifier.replace(/\?.*$/, ''));
  for (const source of [target, target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx')])
    if (existsSync(source) && statSync(source).isFile()) return { file: source };
  throw new Error(`${relative(REPO, from)} imports ${specifier}, which names no file`);
}

/** A module whose imports a graph follows: TypeScript or JavaScript, not data, styles or text. */
export const SCRIPT = /\.[cm]?[jt]sx?$/;

/**
 * Every file a module loads when it runs, itself included, relative to the repository; and the
 * packages it loads from outside.
 */
export function runtimeGraph(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (path: string) => {
    if (files.has(path)) return;
    files.add(path);
    if (!SCRIPT.test(path)) return;
    for (const specifier of importsOf(path, true)) {
      const target = resolved(path, specifier);
      if ('package' in target) packages.add(target.package);
      else visit(target.file);
    }
  };
  visit(resolve(REPO, entry));
  return {
    files: [...files].map((f) => relative(REPO, f)).sort(),
    packages: [...packages].sort(),
  };
}

/**
 * Folders of no source of the repository's own: installed packages, builds, coverage reports,
 * test output and assets.
 */
const NOT_SOURCE = new Set([
  'node_modules',
  'dist',
  'coverage',
  'public',
  'test-results',
  'playwright-report',
]);

/**
 * Every module under a folder, or every file whose name `pattern` matches, by its full path;
 * hidden folders and those above are passed over.
 */
export function sourceFiles(dir: string, pattern = SCRIPT): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name.startsWith('.') || NOT_SOURCE.has(entry.name)
        ? []
        : sourceFiles(path, pattern);
    return entry.isFile() && pattern.test(entry.name) ? [path] : [];
  });
}

/**
 * The cycles of a graph, each the path back to the node it starts from: one for each edge that
 * closes a cycle as a walk in depth, from the nodes in order, meets them.
 */
export function cyclesOf(edges: ReadonlyMap<string, readonly string[]>): string[][] {
  const cycles: string[][] = [];
  const path: string[] = [];
  const done = new Set<string>();
  const visit = (node: string) => {
    const start = path.indexOf(node);
    if (start >= 0) {
      cycles.push([...path.slice(start), node]);
      return;
    }
    if (done.has(node)) return;
    path.push(node);
    for (const next of edges.get(node) ?? []) visit(next);
    path.pop();
    done.add(node);
  };
  for (const node of [...edges.keys()].sort()) visit(node);
  return cycles;
}
