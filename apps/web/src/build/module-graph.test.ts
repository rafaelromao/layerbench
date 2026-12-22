import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * From the working directory, as the other source-reading tests do: a jsdom module has an http
 * URL.
 */
const web = process.cwd();
const repo = resolve(web, '../..');
const core = resolve(repo, 'packages/core');
/** Core's entries by subpath, read from its manifest rather than from an installed copy. */
const coreExports: Record<string, string> = JSON.parse(
  readFileSync(join(core, 'package.json'), 'utf8'),
).exports;

/** `import … from` or `export … from`, type-only ones marked: it stops at a quote or a `;`. */
const FROM = /^\s*(?:import|export)\s+(type\s+)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]/gm;
/** An import for its effect alone, and an `import()`. */
const BARE = /^\s*import\s*['"]([^'"]+)['"]/gm;
const DYNAMIC = /\bimport\s*\(\s*['"]([^'"]+)['"]/g;

/**
 * What a module imports, by specifier, re-exports included. With `runtime`, `import type` and
 * `export type` are left out, as they are erased; every other import counts, one of types alone
 * included, which `verbatimModuleSyntax` keeps.
 */
function importsOf(path: string, runtime: boolean): string[] {
  const code = readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  return [
    ...[...code.matchAll(FROM)].filter((m) => !(runtime && m[1])).map((m) => m[2]),
    ...[...code.matchAll(BARE), ...code.matchAll(DYNAMIC)].map((m) => m[1]),
  ];
}

/**
 * The file a specifier names, from the module at `from`; a package other than core by its name. A
 * path that names no file fails the test, so no import is passed over unread.
 */
function resolved(from: string, specifier: string): { file: string } | { package: string } {
  if (specifier === '@layerbench/core' || specifier.startsWith('@layerbench/core/')) {
    const subpath = `.${specifier.slice('@layerbench/core'.length)}`;
    return { file: resolve(core, coreExports[subpath]) };
  }
  if (!specifier.startsWith('.')) return { package: specifier };
  const target = resolve(dirname(from), specifier);
  for (const source of [target, target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx')])
    if (existsSync(source) && statSync(source).isFile()) return { file: source };
  throw new Error(`${relative(repo, from)} imports ${specifier}, which names no file`);
}

/**
 * Every file a module loads when it runs, itself included, relative to the repository; and the
 * packages it loads from outside.
 */
function runtimeGraph(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (path: string) => {
    if (files.has(path)) return;
    files.add(path);
    if (!/\.tsx?$/.test(path)) return;
    for (const specifier of importsOf(path, true)) {
      const target = resolved(path, specifier);
      if ('package' in target) packages.add(target.package);
      else visit(target.file);
    }
  };
  visit(resolve(repo, entry));
  return {
    files: [...files].map((f) => relative(repo, f)).sort(),
    packages: [...packages].sort(),
  };
}

/**
 * The analysis worker loads the engine and no more. Core's root entry brings every bundled layout,
 * built when it loads, and the worker is handed the layouts it analyzes; so it reads core by the
 * parts it uses.
 */
describe("the analysis worker's modules", () => {
  const { files } = runtimeGraph('apps/web/src/engine/analysis.worker.ts');

  it('include the engine, read from core by its parts', () => {
    expect(files).toContain('apps/web/src/engine/analysis-core.ts');
    expect(files).toContain('packages/core/src/analysis/analyze.ts');
  });

  it("leave out core's root entry and the bundled layouts", () => {
    expect(files).not.toContain('packages/core/src/index.ts');
    expect(files).not.toContain('packages/core/src/layouts/index.ts');
  });
});

/**
 * The analytics Workers check a layout's id against the bundled ones and need nothing else of the
 * Library: the ids load as the documents' files hold them, with no layout schema and no package.
 */
describe("the analytics Workers' modules", () => {
  for (const entry of ['worker/analytics/index.ts', 'worker/analytics/aggregation-worker.ts']) {
    const { files, packages } = runtimeGraph(entry);

    it(`${entry} reads the bundled layouts' ids alone`, () => {
      expect(files).toContain('packages/core/src/layouts/bundled-ids.ts');
      expect(files).not.toContain('packages/core/src/layout/schema.ts');
      expect(files).not.toContain('packages/core/src/layouts/index.ts');
      expect(packages).toEqual([]);
    });
  }
});

/**
 * The layout session asks storage for its sync, and needs nothing of the storage that syncs: the
 * module that says what a sync is loads nothing at run time, its types alone.
 */
describe("the layout session's modules", () => {
  it('ask for a sync without loading the storage that syncs', () => {
    const { files } = runtimeGraph('apps/web/src/layout-session/session.ts');
    expect(files).toContain('apps/web/src/storage/syncing.ts');
    expect(files).not.toContain('apps/web/src/storage/composite.ts');
  });

  it('include what a sync is, which loads nothing else', () => {
    expect(runtimeGraph('apps/web/src/storage/syncing.ts')).toEqual({
      files: ['apps/web/src/storage/syncing.ts'],
      packages: [],
    });
  });
});

/** The engine is below the components and the views: they use it, and it uses neither. */
describe("the engine's imports", () => {
  const engine = resolve(web, 'src/engine');
  const modules = readdirSync(engine, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => join(engine, name));
  const above = ['components', 'views'].map((dir) => resolve(web, 'src', dir) + sep);

  it('are read from every module of the engine', () => {
    expect(modules.map((m) => relative(web, m))).toContain('src/engine/measure-languages.ts');
  });

  it('take nothing from the components or the views, types included', () => {
    const taken = modules.flatMap((module) =>
      importsOf(module, false).flatMap((specifier) => {
        const target = resolved(module, specifier);
        return 'file' in target && above.some((dir) => target.file.startsWith(dir))
          ? [`${relative(web, module)} imports ${relative(web, target.file)}`]
          : [];
      }),
    );
    expect(taken).toEqual([]);
  });
});
