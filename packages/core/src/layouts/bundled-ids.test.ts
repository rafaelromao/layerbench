import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../', import.meta.url));

/** `import … from` or `export … from`, not type-only; it stops at a quote or a semicolon. */
const FROM = /^\s*(?:import|export)\s+(?!type\b)[^'";]*?\bfrom\s*['"]([^'"]+)['"]/gm;
/** An import for its effect alone, and an `import()`. */
const BARE = /^\s*import\s*['"]([^'"]+)['"]/gm;
const DYNAMIC = /\bimport\s*\(\s*['"]([^'"]+)['"]/g;

/**
 * What a module imports when it runs, by specifier: `import type` and `export type` are erased, so
 * they are left out; every other import or re-export counts, one of types alone included.
 */
function runtimeImports(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(FROM), ...code.matchAll(BARE), ...code.matchAll(DYNAMIC)].map(
    (m) => m[1],
  );
}

/**
 * The files of core a module loads, relative to `src`, and the packages it loads from outside. A
 * path that names no file fails the test, so no import is passed over unread.
 */
function moduleGraph(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (path: string) => {
    const file = relative(SRC, path);
    if (files.has(file)) return;
    files.add(file);
    if (!path.endsWith('.ts')) return;
    for (const specifier of runtimeImports(readFileSync(path, 'utf8'))) {
      if (!specifier.startsWith('.')) {
        packages.add(specifier);
        continue;
      }
      const target = resolve(dirname(path), specifier);
      const file = [target, target.replace(/\.js$/, '.ts')].find(
        (f) => existsSync(f) && statSync(f).isFile(),
      );
      if (!file)
        throw new Error(`${relative(SRC, path)} imports ${specifier}, which names no file`);
      visit(file);
    }
  };
  visit(resolve(SRC, entry));
  return { files: [...files].sort(), packages: [...packages].sort() };
}

/**
 * The analytics Workers read the bundled layouts' ids and nothing more of the Library, so the ids
 * load as the raw documents do: no layout schema, no package, no layout built.
 */
describe("the bundled layouts' ids", () => {
  const graph = moduleGraph('layouts/bundled-ids.ts');

  it('load with the documents as their files hold them', () => {
    expect(graph.files).toContain('layouts/documents.ts');
  });

  it('load without the layout schema or a package', () => {
    expect(graph.files).not.toContain('layout/schema.ts');
    expect(graph.packages).toEqual([]);
  });

  it('load without building a layout', () => {
    expect(graph.files).not.toContain('layouts/index.ts');
  });
});
