import { relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cyclesOf, importsOf, REPO, resolved, sourceFiles } from '../test/module-graph.js';

/**
 * The boundaries between the repository's parts, read from the imports their modules hold. Each
 * rule names today's exceptions; one that is no longer needed fails as a new one does, so that
 * the lists only shrink.
 */

const CORE = resolve(REPO, 'packages/core');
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
