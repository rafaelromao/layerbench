import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cyclesOf,
  importsOf,
  REPO,
  resolved,
  runtimeGraph,
  SCRIPT,
  sourceFiles,
} from '../test/module-graph.js';

/**
 * The boundaries between the repository's parts, read from the imports their modules hold. Each
 * rule names today's exceptions; one that is no longer needed fails as a new one does, so that
 * the lists only shrink.
 */

const CORE = resolve(REPO, 'packages/core');
const WEB = resolve(REPO, 'apps/web');
const WORKERS = resolve(REPO, 'worker');
/** Every module of core, its tests included. */
const coreModules = sourceFiles(CORE);

/** A path from the repository's root, as a failure names a file. */
const named = (path: string) => relative(REPO, path);
const within = (dir: string, path: string) => path.startsWith(dir + sep);

type Edge = [importer: string, imported: string];

/**
 * The edges found that a list of exceptions lacks, and those it lists that are gone, each named as
 * a failure names it.
 */
function unlisted(found: Edge[], listed: Edge[], list: string): string[] {
  const say = ([importer, imported]: Edge) => `${importer} imports ${imported}`;
  const have = new Set(found.map(say));
  const allowed = new Set(listed.map(say));
  return [
    ...[...have].filter((edge) => !allowed.has(edge)).map((edge) => `${edge}, which ${list} lacks`),
    ...[...allowed]
      .filter((edge) => !have.has(edge))
      .map((edge) => `${list} says ${edge}, which it no longer does`),
  ];
}

/** The files a module imports; with `runtime`, the ones it loads when it runs. */
function importedFiles(module: string, runtime: boolean): string[] {
  return importsOf(module, runtime).flatMap((specifier) => {
    const target = resolved(module, specifier);
    return 'file' in target ? [target.file] : [];
  });
}

describe("core's modules", () => {
  it('are all read, the parts of a file split in two included', () => {
    expect(coreModules.map(named)).toEqual(
      expect.arrayContaining([
        'packages/core/src/index.ts',
        'packages/core/src/sim/accumulator.ts',
        'packages/core/src/import/keymap-drawer/legends.ts',
        'packages/core/src/sim/resolver.test.ts',
      ]),
    );
  });

  /**
   * Imports alone, types included. A file core reads by its path is not one: `golden/paths.ts`
   * reads the corpora the web app serves, and tests read documents and workflows.
   */
  it('import nothing outside core but Node, the packages core declares and the test runner', () => {
    const manifest = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8'));
    const declared = new Set(['vitest', ...Object.keys(manifest.dependencies ?? {})]);
    const outside = coreModules.flatMap((module) =>
      importsOf(module, false).flatMap((specifier) => {
        const target = resolved(module, specifier);
        if ('file' in target)
          return within(CORE, target.file)
            ? []
            : [`${named(module)} imports ${named(target.file)}`];
        const name = target.package
          .split('/')
          .slice(0, target.package.startsWith('@') ? 2 : 1)
          .join('/');
        return target.package.startsWith('node:') || declared.has(name)
          ? []
          : [`${named(module)} imports ${target.package}`];
      }),
    );
    expect(outside).toEqual([]);
  });

  it('load no cycle of one another when they run', () => {
    const edges = new Map(
      coreModules.map((module) => [
        named(module),
        importedFiles(module, true)
          .filter((file) => within(CORE, file))
          .map(named),
      ]),
    );
    expect(cyclesOf(edges).map((cycle) => cycle.join(' → '))).toEqual([]);
  });
});

/** The page's entries: the module scripts its HTML loads. */
const pageEntries = [
  ...readFileSync(join(WEB, 'index.html'), 'utf8').matchAll(/<script\b[^>]*\bsrc="\/([^"]+)"/g),
].map((m) => named(join(WEB, m[1])));
/** Each Worker's entry: the `main` of a Wrangler configuration. */
const workerEntries = sourceFiles(WORKERS, /^wrangler.*\.jsonc?$/).flatMap((config) => {
  const main = /"main"\s*:\s*"([^"]+)"/.exec(readFileSync(config, 'utf8'));
  return main ? [named(resolve(dirname(config), main[1]))] : [];
});

/**
 * What core's index, the page and each Worker load when they run, by entry. The page's graph
 * follows the worker it starts from a URL, the analysis worker.
 */
const loads = new Map(
  ['packages/core/src/index.ts', ...pageEntries, ...workerEntries].map((entry) => [
    entry,
    runtimeGraph(entry).files,
  ]),
);

describe('what core’s index, the page and the Workers load', () => {
  it('is read from each entry and through what each loads', () => {
    expect([...loads.keys()]).toEqual(
      expect.arrayContaining([
        'apps/web/src/main.tsx',
        'worker/auth.ts',
        'worker/analytics/index.ts',
      ]),
    );
    expect(loads.get('apps/web/src/main.tsx')).toEqual(
      expect.arrayContaining([
        'apps/web/src/engine/analysis.worker.ts',
        'packages/core/src/index.ts',
      ]),
    );
    expect(loads.get('worker/auth.ts')).toEqual(
      expect.arrayContaining([
        'packages/core/src/layouts/library-edit/request.ts',
        'packages/core/src/golden/set.ts',
      ]),
    );
  });

  it('holds no module of core that imports Node', () => {
    const node = [...loads].flatMap(([entry, files]) =>
      files
        .filter((file) => file.startsWith('packages/core/') && SCRIPT.test(file))
        .flatMap((file) =>
          importsOf(resolve(REPO, file), true)
            .filter((specifier) => specifier.startsWith('node:'))
            .map((specifier) => `${file} imports ${specifier}, and ${entry} loads it`),
        ),
    );
    expect(node).toEqual([]);
  });
});

/**
 * The web app's modules, beside its contract, that the Workers' code imports, by importer: a test
 * of short links makes its links as the page does.
 */
const WORKERS_TAKE: Record<string, string[]> = {
  'worker/server/sharing.worker.test.ts': [
    'apps/web/src/url/inline.ts',
    'apps/web/src/url/snapshot-api.ts',
  ],
};

/**
 * The page and the Workers meet in the web app's contract (`apps/web/src/contract/`), which imports
 * nothing. The dev server's configuration and a script of the web app run Worker code, but neither
 * is the page.
 */
describe('the page and the Workers', () => {
  it('meet only in the contract: the page loads no module of the Workers', () => {
    const taken = pageEntries.flatMap((entry) =>
      (loads.get(entry) ?? [])
        .filter((file) => SCRIPT.test(file))
        .flatMap((file) =>
          importedFiles(resolve(REPO, file), true)
            .filter((imported) => within(WORKERS, imported))
            .map((imported) => `${file} imports ${named(imported)}`),
        ),
    );
    expect(taken).toEqual([]);
  });

  it('meet only in the contract: the Workers import from the web app only it, types included', () => {
    const contract = resolve(WEB, 'src/contract');
    const found = sourceFiles(WORKERS).flatMap((module) =>
      importedFiles(module, false)
        .filter((file) => within(WEB, file) && !within(contract, file))
        .map((file): Edge => [named(module), named(file)]),
    );
    const listed = Object.entries(WORKERS_TAKE).flatMap(([importer, modules]) =>
      modules.map((module): Edge => [importer, module]),
    );
    expect(unlisted(found, listed, 'WORKERS_TAKE')).toEqual([]);
  });
});
