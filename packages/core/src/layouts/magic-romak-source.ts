import {
  boardFromPreset,
  type ImportReport,
  importKeymapDrawer,
  readKeymapDrawer,
} from '../import/keymap-drawer.js';
import { applyEdit } from '../layout/edit.js';
import type { Layout } from '../layout/types.js';
import type { KeymapSource } from './keymap-source.js';

/*
 * Magic Romak's letters, layers and combos are what the importer reads from the keymap-drawer file
 * its author keeps for his keymap, `packages/core/fixtures/romak-keymap-drawer.yaml`, copied from
 * github.com/rafaelromao/keyboards. `keymaps/magic-romak.json` is that reading, written by
 * `pnpm keymap` (`scripts/keymap.ts`); `magic-romak-source.test.ts` keeps it what the importer makes
 * of the file. Node and tests only: no module the app loads imports this one.
 */

/** Where the file is: its repository, its path there, and the commit it was copied at. */
export const MAGIC_ROMAK_ORIGIN = {
  repository: 'rafaelromao/keyboards',
  path: 'docs/img/diagrams/keymap-drawer/keymap-drawer.yaml',
  commit: 'b5fd65d45fae51d6d52aca13e1391b7c6aba1178',
};

/** The layers Magic Romak takes, by their name in the file, with the name and id each has here. */
const LAYERS = [
  { source: 'alpha1', name: 'Alpha 1', id: 'alpha1' },
  { source: 'alpha2', name: 'Alpha 2', id: 'alpha2' },
  { source: 'ç-extension', name: 'Ç extension', id: 'ccedil' },
  { source: 'numbers', name: 'Numbers', id: 'num' },
  { source: 'symbols', name: 'Symbols', id: 'sym' },
] as const;

/** The file's text imported as the Import dialog does, onto the 24-key board, its layers' ids set. */
export function importMagicRomakSource(yaml: string): {
  layout: Layout;
  report: ImportReport;
  source: KeymapSource;
} {
  const doc = readKeymapDrawer(yaml);
  const { layout, report } = importKeymapDrawer(doc, {
    name: 'Magic Romak',
    layers: LAYERS.map(({ source, name }) => ({ source, name })),
    board: boardFromPreset('1333+2', 24),
  });
  let renamed = layout;
  LAYERS.forEach(({ id }, i) => {
    const outcome = applyEdit(renamed, { kind: 'setLayerId', layer: renamed.layers[i].id, id });
    if (outcome.status === 'refused') throw new Error(outcome.message);
    if (outcome.status === 'landed') renamed = outcome.layout;
  });
  return {
    layout: renamed,
    report,
    source: {
      source: MAGIC_ROMAK_ORIGIN,
      layers: renamed.layers.map(({ id, name, bindings }) => ({ id, name: name ?? id, bindings })),
      combos: renamed.combos ?? [],
    },
  };
}
