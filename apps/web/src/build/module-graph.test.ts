import { readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf, REPO, resolved, runtimeGraph } from '../test/module-graph.js';

const web = resolve(REPO, 'apps/web');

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
