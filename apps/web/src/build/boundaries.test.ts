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
describe('what core’s index, the page and the Workers load', () => {
  const loads = new Map(
    ['packages/core/src/index.ts', ...pageEntries, ...workerEntries].map((entry) => [
      entry,
      runtimeGraph(entry).files,
    ]),
  );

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
