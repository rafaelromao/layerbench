import { parseYaml } from '../yaml.js';
import {
  type KdCombo,
  type KdDocument,
  type KdKey,
  type KdLayoutSpec,
  type KdOrtho,
  KeymapDrawerError,
} from './types.js';

// ------------------------------------------------------------------ reading the file

export const EMPTY_KEY: KdKey = {
  tap: '',
  hold: '',
  shifted: '',
  left: '',
  right: '',
  tl: '',
  tr: '',
  bl: '',
  br: '',
  type: '',
};

const text = (v: unknown): string =>
  v === null || v === undefined ? '' : typeof v === 'string' ? v : String(v);

/**
 * A table's entry for a name a file gives. An own property only: through its prototype, every
 * object answers to `constructor`, `toString` and `__proto__`, none of them an entry.
 */
export function lookUp<T>(table: Record<string, T>, name: string): T | undefined {
  return Object.hasOwn(table, name) ? table[name] : undefined;
}

/** keymap-drawer's `LayoutKey.from_key_spec`: a string or number is the tap, null is empty. */
function readKey(spec: unknown): KdKey {
  if (spec === null || spec === undefined) return { ...EMPTY_KEY };
  if (typeof spec !== 'object' || Array.isArray(spec)) return { ...EMPTY_KEY, tap: text(spec) };
  const o = spec as Record<string, unknown>;
  return {
    tap: text(o.t ?? o.tap ?? o.center),
    hold: text(o.h ?? o.hold ?? o.bottom),
    shifted: text(o.s ?? o.shifted ?? o.top),
    left: text(o.left),
    right: text(o.right),
    tl: text(o.tl),
    tr: text(o.tr),
    bl: text(o.bl),
    br: text(o.br),
    type: text(o.type),
  };
}

/** A layer may be written flat or as rows; either way it is the keys in order. */
function flatten(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [value];
  return value.flatMap((v) => (Array.isArray(v) ? v : [v]));
}

/**
 * More keys than any keyboard has. A file is the user's own, but a mistyped or hostile one must
 * not have the tab build a board of a billion keys before anything else is checked.
 */
export const MAX_KEYS = 10_000;

function readOrtho(o: Record<string, unknown>): KdOrtho {
  const rows = Number(o.rows);
  const columns = Number(o.columns);
  if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1) {
    throw new KeymapDrawerError('ortho_layout needs whole numbers of rows and columns');
  }
  if (rows * columns > MAX_KEYS) {
    throw new KeymapDrawerError(`ortho_layout has more than ${MAX_KEYS} keys`);
  }
  const thumbs = o.thumbs ?? 0;
  if (!(thumbs === 'MIT' || thumbs === '2x2u' || Number.isInteger(thumbs))) {
    throw new KeymapDrawerError('ortho_layout thumbs is a number, MIT or 2x2u');
  }
  return {
    split: o.split === true,
    rows,
    columns,
    thumbs: thumbs as KdOrtho['thumbs'],
    dropPinky: o.drop_pinky === true,
    dropInner: o.drop_inner === true,
  };
}

function readLayout(value: unknown): KdLayoutSpec {
  if (value === null || value === undefined) return { kind: 'none' };
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new KeymapDrawerError('`layout` must be a mapping');
  }
  const o = value as Record<string, unknown>;
  if (o.ortho_layout && typeof o.ortho_layout === 'object') {
    return { kind: 'ortho', ortho: readOrtho(o.ortho_layout as Record<string, unknown>) };
  }
  if (typeof o.cols_thumbs_notation === 'string') {
    return { kind: 'cpt', spec: o.cols_thumbs_notation };
  }
  for (const source of ['qmk_keyboard', 'zmk_keyboard', 'qmk_info_json', 'dts_layout'] as const) {
    if (typeof o[source] === 'string') {
      const layoutName = typeof o.layout_name === 'string' ? o.layout_name : undefined;
      return { kind: 'named', source, name: o[source] as string, layoutName };
    }
  }
  return { kind: 'none' };
}

/** Read a keymap-drawer YAML file. Throws a `KeymapDrawerError` or `YamlError` saying what is wrong. */
export function readKeymapDrawer(source: string): KdDocument {
  const doc = parseYaml(source);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new KeymapDrawerError(
      'not a keymap-drawer file: expected `layout`, `layers` and `combos`',
    );
  }
  const o = doc as Record<string, unknown>;
  if (!o.layers || typeof o.layers !== 'object' || Array.isArray(o.layers)) {
    throw new KeymapDrawerError('not a keymap-drawer file: there is no `layers` mapping');
  }
  const layers: KdDocument['layers'] = [];
  let total = 0;
  for (const [name, keys] of Object.entries(o.layers as Record<string, unknown>)) {
    const flat = flatten(keys);
    // Aliases let a few lines of YAML stand for any number of keys; the count is what matters.
    total += flat.length;
    if (total > MAX_KEYS) throw new KeymapDrawerError(`the layers have more than ${MAX_KEYS} keys`);
    layers.push({ name, keys: flat.map(readKey) });
  }
  if (layers.length === 0) throw new KeymapDrawerError('the file has no layers');
  const combos: KdCombo[] = [];
  for (const c of Array.isArray(o.combos) ? o.combos : []) {
    if (!c || typeof c !== 'object') continue;
    const co = c as Record<string, unknown>;
    const p = co.p ?? co.key_positions;
    const tk = co.tk ?? co.trigger_keys;
    const l = co.l ?? co.layers;
    combos.push({
      positions: Array.isArray(p) ? p.map((n) => Number(n)) : null,
      triggers: Array.isArray(tk) ? tk.map(readKey) : null,
      key: readKey(co.k ?? co.key),
      layers: Array.isArray(l) ? l.map(text) : [],
    });
  }
  return { layout: readLayout(o.layout), layers, combos };
}
