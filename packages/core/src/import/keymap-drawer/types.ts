export class KeymapDrawerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeymapDrawerError';
  }
}

/** One key's legends, keymap-drawer's `LayoutKey`. */
export interface KdKey {
  tap: string;
  hold: string;
  shifted: string;
  left: string;
  right: string;
  tl: string;
  tr: string;
  bl: string;
  br: string;
  type: string;
}

export interface KdCombo {
  positions: number[] | null;
  triggers: KdKey[] | null;
  key: KdKey;
  layers: string[];
}

export interface KdOrtho {
  split: boolean;
  rows: number;
  columns: number;
  thumbs: number | 'MIT' | '2x2u';
  dropPinky: boolean;
  dropInner: boolean;
}

/** The physical layout, as the file names it. */
export type KdLayoutSpec =
  | { kind: 'ortho'; ortho: KdOrtho }
  | { kind: 'cpt'; spec: string }
  | {
      kind: 'named';
      source: 'qmk_keyboard' | 'zmk_keyboard' | 'qmk_info_json' | 'dts_layout';
      name: string;
      layoutName?: string;
    }
  | { kind: 'none' };

export interface KdDocument {
  layout: KdLayoutSpec;
  layers: { name: string; keys: KdKey[] }[];
  combos: KdCombo[];
}
