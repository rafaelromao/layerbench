import { readFileSync, writeFileSync } from 'node:fs';
import { corePath } from '../src/golden/paths.js';
import { importMagicRomakSource } from '../src/layouts/magic-romak-source.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The writer of `src/layouts/keymaps/magic-romak.json`: what the importer makes of the keymap-drawer
 * file Magic Romak's author keeps for his keymap, `fixtures/romak-keymap-drawer.yaml`. `pnpm keymap`
 * bundles this file into `dist/` and runs it with Node; `magic-romak-source.test.ts` keeps the file
 * equal to the import.
 */
await withinTimeLimit('pnpm keymap', 30_000, () => {
  const yaml = readFileSync(corePath('fixtures/romak-keymap-drawer.yaml'), 'utf8');
  writeFileSync(
    corePath('src/layouts/keymaps/magic-romak.json'),
    `${JSON.stringify(importMagicRomakSource(yaml).source, null, 2)}\n`,
  );
});
