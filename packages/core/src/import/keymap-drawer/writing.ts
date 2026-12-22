import type { GeometryFamily, GeometryKey, Hand } from '../../geometry/types.js';
import { BADGE } from '../../layout/labels.js';
import type { Binding, Layout } from '../../layout/types.js';
import { heldModsLegend, MOD_LEGEND } from './legends.js';
import type { KdKey } from './types.js';

// ------------------------------------------------------------------ writing a file

const PLAIN_UNSAFE = /^[-?:,[\]{}#&*!|>'"%@`\s]|[,[\]{}]|: |\s#|\s$|^$/;

/**
 * A legend as a YAML scalar keymap-drawer reads back as the same text. keymap-drawer loads files
 * with PyYAML, which follows YAML 1.1: besides numbers, nulls and its many booleans, a bare `=` is
 * its `value` tag, which it cannot construct, and `<<` is a merge key — so all of those are quoted.
 */
function quote(value: string): string {
  if (/[\n\t"\\\p{C}]/u.test(value.replace(/'/g, ''))) return JSON.stringify(value);
  const resolvesElsewhere =
    /^(null|Null|NULL|~|=|<<|true|True|TRUE|false|False|FALSE|y|Y|yes|Yes|YES|n|N|no|No|NO|on|On|ON|off|Off|OFF)$/.test(
      value,
    ) || /^[-+]?(\.?[0-9]|0x|0o|\.inf|\.nan)/i.test(value);
  if (!resolvesElsewhere && !PLAIN_UNSAFE.test(value)) return value;
  return `'${value.replace(/'/g, "''")}'`;
}

function flowKey(k: Partial<KdKey>): string {
  const fields = (['t', 'h', 's', 'tr', 'type'] as const)
    .map((f) => {
      const v =
        f === 't' ? k.tap : f === 'h' ? k.hold : f === 's' ? k.shifted : f === 'tr' ? k.tr : k.type;
      return v ? `${f}: ${quote(v)}` : '';
    })
    .filter(Boolean);
  if (fields.length === 1 && k.tap) return quote(k.tap);
  if (fields.length === 0) return "''";
  return `{${fields.join(', ')}}`;
}

/** How a binding is drawn in keymap-drawer's terms. */
function legendOf(
  b: Binding | undefined,
  layerName: (id: string) => string,
  upper: boolean,
): Partial<KdKey> {
  if (!b || b.kind === 'trans') return upper ? { tap: '▽', type: 'trans' } : {};
  switch (b.kind) {
    case 'none':
      return {};
    case 'kp': {
      const s = b.symbol ?? b.keycode ?? '';
      const tap = s === ' ' ? 'SPACE' : /^[a-z]$/.test(s) ? s.toUpperCase() : s;
      const shifted = b.shifted !== undefined && b.shifted !== s.toUpperCase() ? b.shifted : '';
      return { tap, shifted };
    }
    case 'mo':
      return { tap: layerName(b.layer) };
    case 'sl':
      return { tap: layerName(b.layer), hold: 'sticky' };
    case 'tog':
      return { tap: layerName(b.layer), hold: 'toggle' };
    case 'to':
      return { tap: layerName(b.layer), hold: 'to' };
    case 'auto_layer':
      return { tap: layerName(b.layer), hold: 'auto' };
    case 'lt':
      return { ...legendOf(b.tap, layerName, false), hold: layerName(b.layer) };
    case 'hold_tap': {
      const hold =
        b.hold.kind === 'mod'
          ? heldModsLegend(b.hold)
          : b.hold.kind === 'mo'
            ? layerName(b.hold.layer)
            : (legendOf(b.hold, layerName, false).tap ?? '');
      return { ...legendOf(b.tap, layerName, false), hold };
    }
    case 'mod':
      return { tap: MOD_LEGEND[b.mod] };
    case 'sk':
      return { tap: MOD_LEGEND[b.mod], hold: 'sticky' };
    case 'caps_word':
      return { tap: 'CAPS_WORD' };
    case 'key_repeat':
      return { tap: 'REPEAT' };
    case 'macro':
      // The corner mark is what tells a macro typing `qu` from a key named QU on the way back in.
      return b.symbols ? { tap: b.symbols, tr: BADGE.macro } : { tap: BADGE.macro };
    case 'unicode':
      return { tap: b.symbol, shifted: b.shiftedSymbol ?? '', tr: BADGE.unicode };
    case 'dead_key':
      return { tap: b.diacritic, shifted: b.shifted ?? '' };
    case 'adaptive':
      // Drawn as what it types by default, with the board's mark; the branches have no field.
      return b.default
        ? { ...legendOf(b.default, layerName, false), tr: BADGE.adaptive }
        : { tap: BADGE.adaptive };
    case 'mod_morph':
      return legendOf(b.default, layerName, upper);
    case 'layer_morph':
      return legendOf(b.inactive, layerName, upper);
    case 'sentence_morph':
      return legendOf(b.default, layerName, upper);
    // The space it types: what it does after a sentence's end has no field.
    case 'sentence_space':
      return { tap: 'SPACE' };
    case 'tap_dance':
      return { ...legendOf(b.bindings[0], layerName, false), tr: BADGE.tapDance };
  }
}

/**
 * The cols+thumbs notation for a columnar board: per hand the keys in each column, with `^` and
 * `v` saying where a short column sits, then the thumbs. Null for a row-staggered board, which
 * keymap-drawer can only draw from a named keyboard.
 */
export function colsThumbsNotation(keys: GeometryKey[], family: GeometryFamily): string | null {
  if (family !== 'columnar') return null;
  if (keys.some((k) => k.row !== 3 && (k.w !== 1 || k.h !== 1))) return null;
  const alphas = keys.filter((k) => k.row !== 3);
  const maxPerColumn = (hand: Hand) => {
    const cols = new Map<number, GeometryKey[]>();
    for (const k of alphas.filter((a) => a.hand === hand)) {
      cols.set(k.col, [...(cols.get(k.col) ?? []), k]);
    }
    return cols;
  };
  const left = maxPerColumn('L');
  const right = maxPerColumn('R');
  const rows = alphas.map((k) => k.row);
  const top = Math.min(...rows);
  const tallest = Math.max(...[...left.values(), ...right.values()].map((c) => c.length));
  const column = (c: GeometryKey[]) => {
    const n = c.length;
    const first = Math.min(...c.map((k) => k.row)) - top;
    const shift = 2 * first - tallest + n;
    return `${n}${shift > 0 ? 'v'.repeat(shift) : '^'.repeat(-shift)}`;
  };
  const half = (cols: Map<number, GeometryKey[]>, hand: Hand) => {
    const order = [...cols.keys()].sort((a, b) => (hand === 'L' ? a - b : b - a));
    return order.map((c) => column(cols.get(c) as GeometryKey[])).join('');
  };
  const thumbs = (hand: Hand) => keys.filter((k) => k.hand === hand && k.row === 3).length;
  if (left.size < 2 || right.size < 2) return null;
  const l = half(left, 'L') + (thumbs('L') > 0 ? `+${thumbs('L')}` : '');
  const r = (thumbs('R') > 0 ? `${thumbs('R')}+` : '') + half(right, 'R');
  return `${l} ${r}`;
}

/** The keys of a board in keymap-drawer's order: row by row, left to right, thumbs last. */
export function drawerOrder(keys: GeometryKey[]): GeometryKey[] {
  return [...keys].sort(
    (a, b) => a.row - b.row || (a.hand === b.hand ? 0 : a.hand === 'L' ? -1 : 1) || a.x - b.x,
  );
}

/**
 * A keymap-drawer file for a layout: each layer's keys as they are drawn, row by row, and its
 * combos. It is a drawing: what a legend cannot say — an adaptive key's branches, a macro's steps —
 * is drawn and not written, so reading the file back leaves those keys unset.
 */
export function exportKeymapDrawer(
  layout: Layout,
  board: { keys: GeometryKey[]; family: GeometryFamily },
  /**
   * What a key does on a layer, its layer's `'*'` default applied to a key it does not list: one
   * that shows through is drawn transparent, one that does nothing is drawn empty.
   */
  bindingsOf: (layerIdx: number, keyId: string) => Binding | undefined,
  /** The keys held or tapped to reach a layer, which keymap-drawer marks `held` there. */
  held?: (layerIdx: number, keyId: string) => boolean,
): string {
  const geometryKeys = board.keys;
  const order = drawerOrder(geometryKeys);
  const position = new Map(order.map((k, i) => [k.id, i]));
  const names = new Map(layout.layers.map((l) => [l.id, l.name ?? l.id]));
  const layerName = (id: string) => names.get(id) ?? id;
  const lines: string[] = [];
  const notation = colsThumbsNotation(geometryKeys, board.family);
  if (notation) {
    lines.push('layout:', `  cols_thumbs_notation: ${quote(notation)}`);
  } else {
    lines.push(
      '# keymap-drawer needs a named keyboard for this board, for example:',
      '# layout:',
      '#   qmk_keyboard: <your keyboard>',
    );
  }
  lines.push('layers:');
  layout.layers.forEach((layer, li) => {
    lines.push(`  ${quote(layer.name ?? layer.id)}:`);
    const rows = new Map<number, GeometryKey[]>();
    for (const k of order) rows.set(k.row, [...(rows.get(k.row) ?? []), k]);
    for (const [, keys] of [...rows.entries()].sort(([a], [b]) => a - b)) {
      const cells = keys.map((k) => {
        // What the key does, listed or not: a layer that leaves its other keys doing nothing
        // draws them empty, which reads back as doing nothing, and not as keys that show through.
        const b = bindingsOf(li, k.id);
        // A key held or tapped to get to this layer is drawn as keymap-drawer's own parser marks
        // one. Only where it is transparent: `held` reads back as transparent.
        if (li > 0 && b?.kind === 'trans' && held?.(li, k.id)) return flowKey({ type: 'held' });
        return flowKey(legendOf(b, layerName, li > 0));
      });
      lines.push(`  - [${cells.join(', ')}]`);
    }
  });
  const combos = (layout.combos ?? []).filter((c) => c.keys.every((k) => position.has(k)));
  if (combos.length > 0) {
    lines.push('combos:');
    for (const c of combos) {
      const p = c.keys.map((k) => position.get(k));
      const l = c.layers?.length
        ? `, l: [${c.layers.map((id) => quote(layerName(id))).join(', ')}]`
        : '';
      lines.push(
        `  - {p: [${p.join(', ')}], k: ${flowKey(legendOf(c.binding, layerName, false))}${l}}`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}
