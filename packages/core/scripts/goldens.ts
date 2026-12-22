import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { goldenDocuments } from '../src/golden/documents.js';
import { writeInlineBlob } from '../src/golden/inline-blob.js';
import { goldenPath } from '../src/golden/paths.js';
import { buildGoldenReport, goldenMatrix, goldenName } from '../src/golden/report.js';
import { toCanonicalJson } from '../src/layout/json.js';
import { bundledLayout, documentedLayout } from '../src/layouts/index.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * Regenerates every golden report, bundled layout document and the inline share blob from this
 * engine: `pnpm goldens`, which bundles this file into `dist/` and runs it with Node.
 *
 * It finds `golden/` and `fixtures/` through `src/golden/paths.ts`, from the package's own folder,
 * exactly as the parity suite does, wherever the bundle is.
 *
 * Review the diff afterwards. On a clean tree it must produce no change; a dirty tree means the
 * engine's output moved.
 */
await withinTimeLimit('pnpm goldens', 300_000, () => {
  mkdirSync(goldenPath('layouts'), { recursive: true });
  const cases = goldenMatrix();
  const expected = new Set(cases.map(goldenName));

  // Documents first: the parity suite resolves a report's layout from `layouts/`, so writing the
  // reports before the documents they describe would pin them against the previous keymap.
  for (const layout of goldenDocuments()) {
    writeFileSync(goldenPath(`layouts/${layout.id}.json`), JSON.stringify(toCanonicalJson(layout)));
  }

  for (const c of cases) {
    const report = buildGoldenReport(c, documentedLayout(c.layout));
    writeFileSync(goldenPath(goldenName(c)), JSON.stringify(report));
  }

  // A report file with no case behind it is read by nothing and would drift silently.
  for (const f of readdirSync(goldenPath('.'))) {
    if (f.endsWith('.json') && !expected.has(f)) unlinkSync(goldenPath(f));
  }

  // The share-link blob: `?layout=inline:…` round-trips through this exact framing. A file that
  // holds the same text is left as it is: another Node's zlib writes other bytes for it.
  const magic = bundledLayout('magic-romak');
  if (magic) {
    writeInlineBlob(goldenPath('inline-magic-romak.txt'), JSON.stringify(toCanonicalJson(magic)));
  }
});
