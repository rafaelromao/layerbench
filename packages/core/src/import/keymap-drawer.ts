/**
 * keymap-drawer (https://github.com/caksoylar/keymap-drawer, MIT) describes a keymap as the
 * legends drawn on each key, layer by layer, over a physical layout. This reads that description
 * into a layout, and writes one back.
 *
 * A legend is what a key shows, not what it does, so reading one is interpretation: `A` is the
 * letter, `LSHFT` with `sticky` underneath is a one-shot shift, a layer's name is a key that
 * reaches it. The layout read is what making it in the editor gives: whatever the simulator does not
 * model (Bluetooth, media, a firmware behaviour it has no model of) is a key left unset.
 */

export {
  type ChosenLayer,
  type ImportReport,
  importKeymapDrawer,
  type KeymapDrawerImport,
  type LayerReport,
} from './keymap-drawer/importing.js';
export { type LegendContext, type LegendReading, readLegend } from './keymap-drawer/legends.js';
export {
  cptKeys,
  orthoKeys,
  type PhysicalKey,
  qmkInfoKeys,
} from './keymap-drawer/physical-layouts.js';
export {
  boardFromKeys,
  boardFromPreset,
  letterWeights,
  type Placement,
  placeKeys,
  presetOrder,
  presetsWithKeys,
  type ResolvedBoard,
} from './keymap-drawer/placing.js';
export { MAX_KEYS, readKeymapDrawer } from './keymap-drawer/reading.js';
export {
  type KdCombo,
  type KdDocument,
  type KdKey,
  type KdLayoutSpec,
  type KdOrtho,
  KeymapDrawerError,
} from './keymap-drawer/types.js';
export { colsThumbsNotation, drawerOrder, exportKeymapDrawer } from './keymap-drawer/writing.js';
