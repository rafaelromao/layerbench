import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cyclesOf, importsIn, REPO, resolved } from './module-graph.js';

describe('the imports read from a module', () => {
  it('include one after a string that holds a comment’s opening, as a glob does', () => {
    const code = ["const glob = '**/*.ts';", "import { a } from './a.js';", '/** b */'];
    expect(importsIn(code.join('\n'), true)).toEqual(['./a.js']);
  });

  it('leave out what a comment or a template literal holds', () => {
    const code = [
      "// import x from './line.js';",
      "/* import y from './block.js'; */",
      'const source = `',
      "  import z from './template.js';",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a substitution, in the source read
      "  ${`await import('./nested.js')`}",
      '`;',
      "const s = 1; // import('./trailing.js')",
      "export { w } from './w.js';",
    ];
    expect(importsIn(code.join('\n'), true)).toEqual(['./w.js']);
  });

  it('include one after a regular expression that holds a quote, a backtick or a slash', () => {
    const code = [
      'const PUNCTUATION = /[!-/:-@[-`{-~]/;',
      'const QUOTE = /[\'"]/g;',
      'const SLASHES = /\\/*/;',
      "import { a } from './a.js';",
      "const ratio = width / height; const tick = '/`';",
      "import { b } from './b.js';",
      '/** c */',
    ];
    expect(importsIn(code.join('\n'), true)).toEqual(['./a.js', './b.js']);
  });

  it('leave type-only imports out of what runs, and keep them in the rest', () => {
    const code = [
      "import type { A } from './a-types.js';",
      "export type { B } from './b-types.js';",
      "import { type C } from './c.js';",
      "export * from './all.js';",
    ];
    expect(importsIn(code.join('\n'), true)).toEqual(['./c.js', './all.js']);
    expect(importsIn(code.join('\n'), false)).toEqual([
      './a-types.js',
      './b-types.js',
      './c.js',
      './all.js',
    ]);
  });

  it('include a worker started from a URL beside the module', () => {
    const code =
      "new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });";
    expect(importsIn(code, true)).toEqual(['./analysis.worker.ts']);
  });
});

describe('the file an import names', () => {
  const pages = resolve(REPO, 'apps/web/src/guide/pages.ts');

  it('is the file before a query, as a raw import has', () => {
    expect(resolved(pages, '../../../../docs/guide/README.md?raw')).toEqual({
      file: resolve(REPO, 'docs/guide/README.md'),
    });
  });

  it('is none for a subpath core does not export, and the importer is named', () => {
    expect(() => resolved(pages, '@layerbench/core/src/index.ts')).toThrow(
      'apps/web/src/guide/pages.ts imports @layerbench/core/src/index.ts, which core does not export',
    );
  });
});

describe('the cycles of a graph', () => {
  it('are each a path back to where it starts', () => {
    const edges = new Map([
      ['a.ts', ['b.ts']],
      ['b.ts', ['c.ts', 'd.ts']],
      ['c.ts', ['a.ts']],
      ['d.ts', ['d.ts']],
    ]);
    expect(cyclesOf(edges)).toEqual([
      ['a.ts', 'b.ts', 'c.ts', 'a.ts'],
      ['d.ts', 'd.ts'],
    ]);
  });

  it('are none where every path goes one way, though two meet', () => {
    const edges = new Map([
      ['a.ts', ['b.ts', 'c.ts']],
      ['b.ts', ['d.ts']],
      ['c.ts', ['d.ts']],
    ]);
    expect(cyclesOf(edges)).toEqual([]);
  });
});
