import { existsSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * The folder, as a URL ending in `/`, of the nearest `package.json` at or above the folder of the
 * module at `from`. From `src/golden/` here and from a script bundled into `dist/` it is the same
 * folder, `packages/core`, so a path found from it does not move with the code that asks for it.
 */
export function nearestPackage(from: string | URL): URL {
  let dir = fileURLToPath(new URL('.', from));
  while (!existsSync(join(dir, 'package.json'))) {
    const up = dirname(dir);
    if (up === dir) throw new Error(`No package.json above ${fileURLToPath(from)}`);
    dir = up;
  }
  return pathToFileURL(dir.endsWith(sep) ? dir : `${dir}${sep}`);
}

let core: URL | undefined;

/** Absolute path of `rel` from `packages/core`, for this package's scripts and tests. */
export function corePath(rel: string): string {
  core ??= nearestPackage(import.meta.url);
  return fileURLToPath(new URL(rel, core));
}

/** Absolute path of a file under `packages/core/golden` (reports dumped from the reference app). */
export function goldenPath(rel: string): string {
  return corePath(`golden/${rel}`);
}

/** Absolute path of a checked-in fixture corpus. */
export function fixturePath(rel: string): string {
  return corePath(`fixtures/${rel}`);
}

/** Root of the built corpora the web app serves. */
export function corporaRoot(): string {
  return corePath('../../apps/web/public/corpora');
}
