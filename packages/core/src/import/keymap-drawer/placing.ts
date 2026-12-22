import {
  columnFinger,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
  keyId,
} from '../../geometry/presets.js';
import type { GeometryKey, Hand, Row } from '../../geometry/types.js';
import type { GeometryRef } from '../../layout/types.js';
import { symbolOf } from './legends.js';
import { cptKeys, type PhysicalKey } from './physical-layouts.js';
import type { KdDocument } from './types.js';

// ------------------------------------------------------------------ placing keys on the model

export interface Placement {
  hand: Hand;
  row: Row;
  col: number;
}

/** Columns a hand of `n` columns occupies, outermost first, in the model's numbering. */
const FIRST_COLUMN: Record<number, number> = { 1: 4, 2: 3, 3: 2, 4: 1, 5: 1, 6: 0 };

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * The first of the rows at heights `rows` that a column's keys, top to bottom, sit on best; where
 * two fit as well, the one `rather` scores higher, else the upper.
 */
function fitColumn(
  keys: PhysicalKey[],
  column: number[],
  rows: number[],
  rather: (first: number) => number = () => 0,
): number {
  let best = 0;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let s = 0; s + column.length <= rows.length; s++) {
    const cost = column.reduce((sum, i, j) => sum + Math.abs(keys[i].y - rows[s + j]), 0);
    if (cost < bestCost - 1e-9 || (cost < bestCost + 1e-9 && rather(s) > rather(best))) {
      best = s;
      bestCost = Math.min(cost, bestCost);
    }
  }
  return best;
}

/**
 * Keys grouped into columns, left to right: a key joins a column within half a key of the
 * column's middle, never through a neighbour, so a key between two columns is a column of its own.
 */
function columnsByX(idx: number[], keys: PhysicalKey[]): number[][] {
  const columns: { keys: number[]; x: number }[] = [];
  for (const i of [...idx].sort((a, b) => keys[a].x - keys[b].x || keys[a].y - keys[b].y)) {
    const last = columns[columns.length - 1];
    if (last && keys[i].x - last.x < 0.5) {
      last.keys.push(i);
      last.x += (keys[i].x - last.x) / last.keys.length;
    } else columns.push({ keys: [i], x: keys[i].x });
  }
  return columns.map((c) => c.keys);
}

/**
 * Map physical keys by hand, row and column. Keep all four rows on a Sofle.
 * On other boards, weights favor the three rows with the most letters.
 * Positions that do not fit come back as null.
 */
export function placeKeys(
  keys: PhysicalKey[],
  weights: number[] = [],
): {
  placed: (Placement | null)[];
  dropped: number[];
} {
  const hands: Hand[] = new Array(keys.length);
  const parts = new Set(keys.map((k) => k.part));
  if (parts.size === 2 && !parts.has(null)) {
    keys.forEach((k, i) => {
      hands[i] = k.part === 0 ? 'L' : 'R';
    });
  } else {
    const xs = [...new Set(keys.map((k) => k.x))].sort((a, b) => a - b);
    let cut = (xs[0] + xs[xs.length - 1]) / 2;
    let widest = 0;
    for (let i = 1; i < xs.length; i++) {
      if (xs[i] - xs[i - 1] > widest) {
        widest = xs[i] - xs[i - 1];
        if (widest >= 1.5) cut = (xs[i] + xs[i - 1]) / 2;
      }
    }
    keys.forEach((k, i) => {
      hands[i] = k.x < cut ? 'L' : 'R';
    });
  }

  // Thumbs, where the layout does not say:
  // - the keys turned 5° or more against the rest of their hand, toward the middle of the board
  //   (clockwise on the left), in the band of such keys at its bottom: a splay turns every column
  //   a little, either way, and the thumbs further;
  // - the lowest band of a hand when it has fewer keys than the band above it;
  // - on a hand with turned thumbs, a key alone in its column, a row or more below the columns
  //   over it, as the Kyria's flat thumb keys are.
  const thumb: boolean[] = keys.map((k) => k.thumb ?? false);
  if (keys.some((k) => k.thumb === null)) {
    for (const hand of ['L', 'R'] as Hand[]) {
      const idx = keys.map((_, i) => i).filter((i) => hands[i] === hand);
      if (idx.length === 0) continue;
      const maxY = Math.max(...idx.map((i) => keys[i].y));
      // The hand's own turn, its median; a hand turned less than 5° counts as flat.
      const usual = median(idx.map((i) => keys[i].r));
      const turn = Math.abs(usual) >= 5 ? usual : 0;
      const inward = hand === 'L' ? 1 : -1;
      const turned = idx
        .filter((i) => (keys[i].r - turn) * inward >= 5)
        .sort((a, b) => keys[b].y - keys[a].y);
      let floor = maxY;
      for (const i of turned) {
        if (floor - keys[i].y > 1) break;
        thumb[i] = true;
        floor = keys[i].y;
      }
      const bottom = idx.filter((i) => keys[i].y > maxY - 0.75);
      const above = idx.filter((i) => keys[i].y <= maxY - 0.75 && keys[i].y > maxY - 1.75);
      if (bottom.length < above.length) for (const i of bottom) thumb[i] = true;
      if (!turned.some((i) => thumb[i])) continue;
      const columns = columnsByX(
        idx.filter((i) => !thumb[i]),
        keys,
      );
      const lowest = (c: number[]) => Math.max(...c.map((j) => keys[j].y));
      for (const c of columns) {
        if (c.length > 1) continue;
        const k = keys[c[0]];
        const over = columns.filter(
          (o) => o !== c && o.some((j) => Math.abs(keys[j].x - k.x) < 1 && keys[j].y < k.y),
        );
        if (over.length > 0 && over.every((o) => k.y - lowest(o) >= 1 - 1e-9)) thumb[c[0]] = true;
      }
    }
  }

  const placed: (Placement | null)[] = keys.map(() => null);
  const dropped: number[] = [];
  for (const hand of ['L', 'R'] as Hand[]) {
    // Alpha columns, outermost first. More than six lose those with the fewest keys, the inner
    // ones on a tie: the outer pinky column stays.
    const alphas = keys.map((_, i) => i).filter((i) => hands[i] === hand && !thumb[i]);
    const columns = columnsByX(alphas, keys);
    const outerFirst = hand === 'L' ? columns : [...columns].reverse();
    const fewest = outerFirst
      .map((_, k) => k)
      .sort((a, b) => outerFirst[a].length - outerFirst[b].length || b - a)
      .slice(0, Math.max(0, outerFirst.length - 6));
    for (const k of fewest) dropped.push(...outerFirst[k]);
    const sorted = outerFirst
      .filter((_, k) => !fewest.includes(k))
      .map((c) => [...c].sort((a, b) => keys[a].y - keys[b].y));
    // A hand taller than three rows keeps the three worth most, and the bottom three on a tie: a
    // number row goes, and so does a row under the letters. The tallest columns set the rows, and
    // every column taller than three is cut to the three kept; a shorter one keeps all its keys.
    const height = Math.max(0, ...sorted.map((c) => c.length));
    // Preserve a complete Sofle matrix. Other shapes retain the existing three-row fit.
    const numberRow =
      sorted.length === 6 &&
      sorted.every((c) => c.length === 4) &&
      keys.filter((_, i) => hands[i] === hand && thumb[i]).length === 5;
    if (height > 3 && !numberRow) {
      const tallest = sorted.filter((c) => c.length === height);
      const rows = Array.from({ length: height }, (_, r) =>
        median(tallest.map((c) => keys[c[r]].y)),
      );
      const over = sorted.filter((c) => c.length > 3);
      const worth = (top: number) => {
        let sum = 0;
        for (const c of over) {
          const s = fitColumn(keys, c, rows);
          c.forEach((i, j) => {
            if (s + j >= top && s + j < top + 3) sum += weights[i] ?? 0;
          });
        }
        return sum;
      };
      let top = height - 3;
      for (let s = top - 1; s >= 0; s--) if (worth(s) > worth(top)) top = s;
      for (const c of over) {
        // Half a row off the tallest, a column fits two places as well: the one keeping more.
        const kept = (s: number) => c.filter((_, j) => s + j >= top && s + j < top + 3).length;
        const s = fitColumn(keys, c, rows, kept);
        c.forEach((i, j) => {
          if (s + j < top || s + j >= top + 3) dropped.push(i);
        });
      }
    }
    const cols = sorted
      .map((c) => c.filter((i) => !dropped.includes(i)))
      .filter((c) => c.length > 0);
    const first = FIRST_COLUMN[cols.length] ?? 0;
    const full = Math.max(0, ...cols.map((c) => c.length));
    const ref: number[] = [];
    if (full >= 2) {
      const tall = cols.filter((c) => c.length === full);
      for (let r = 0; r < full; r++) ref.push(median(tall.map((c) => keys[c[r]].y)));
      while (ref.length < 3) ref.push(ref[ref.length - 1] + 1);
    } else if (full === 1) {
      const y = median(cols.map((c) => keys[c[0]].y));
      ref.push(y - 1, y, y + 1);
    }
    cols.forEach((c, k) => {
      // A board no taller than two keys is its top and home rows, as the 18-key preset has it.
      const best = full === 1 ? 1 : fitColumn(keys, c, ref);
      c.forEach((i, j) => {
        placed[i] = { hand, row: (best + j - (numberRow ? 1 : 0)) as Row, col: first + k };
      });
    });

    // Thumbs, innermost first.
    const thumbs = keys.map((_, i) => i).filter((i) => hands[i] === hand && thumb[i]);
    thumbs.sort((a, b) => (hand === 'L' ? keys[b].x - keys[a].x : keys[a].x - keys[b].x));
    thumbs.forEach((i, j) => {
      if (j < 6) placed[i] = { hand, row: 3, col: j };
      else dropped.push(i);
    });
  }
  return { placed, dropped: dropped.sort((a, b) => a - b) };
}

/** The board a file is imported onto, and the model's key id for each of its positions. */
export interface ResolvedBoard {
  geometry: GeometryRef;
  /** For each keymap-drawer position, the key it lands on, or null where the board has none. */
  ids: (string | null)[];
  description: string;
}

/**
 * The keys of a board grouped by column — each hand's alpha columns top to bottom, and its thumbs —
 * which is what two boards must share to be the same board, whatever rows their short columns sit
 * on. A two-key column drawn half a key down is on the top two rows to keymap-drawer and may be on
 * the lower two in a preset; either way its upper key is the upper key.
 */
function columnsOf<T extends { hand: Hand; row: Row; col: number }>(keys: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const k of keys) {
    const g = `${k.hand}${k.row === 3 ? 'T' : 'A'}${k.col}`;
    groups.set(g, [...(groups.get(g) ?? []), k]);
  }
  for (const list of groups.values()) list.sort((a, b) => a.row - b.row);
  return groups;
}

/** The preset a set of placed keys is, and the preset key each lands on — or null. */
function matchPreset(
  placed: (Placement | null)[],
  only?: string,
): { presetId: string; ids: (string | null)[] } | null {
  const present = placed
    .map((p, i) => (p ? { ...p, i } : null))
    .filter((p): p is Placement & { i: number } => p !== null);
  const mine = columnsOf(present);
  for (const presetId of only ? [only] : GEOMETRY_PRESET_IDS) {
    const g = getGeometryPreset(presetId);
    if (g.family !== 'columnar') continue;
    const theirs = columnsOf(g.keys);
    if (theirs.size !== mine.size) continue;
    let same = true;
    for (const [group, list] of mine) {
      if ((theirs.get(group)?.length ?? -1) !== list.length) same = false;
    }
    if (!same) continue;
    const ids: (string | null)[] = placed.map(() => null);
    for (const [group, list] of mine) {
      const target = theirs.get(group) as GeometryKey[];
      list.forEach((k, j) => {
        ids[k.i] = target[j].id;
      });
    }
    return { presetId, ids };
  }
  return null;
}

/**
 * The board for a physical layout: a preset when the keys are one of the presets' — so an import
 * gets the preset's drawing and every analysis tuned for it — and otherwise a board of its own,
 * drawn from the file's positions. `weights` is what each position is worth keeping, from the file
 * read onto it (`letterWeights`).
 */
export function boardFromKeys(
  keys: PhysicalKey[],
  name: string,
  weights: number[] = [],
): ResolvedBoard {
  const { placed, dropped } = placeKeys(keys, weights);
  const note = dropped.length > 0 ? `; ${dropped.length} keys the model has no place for` : '';
  const preset = matchPreset(placed);
  if (preset) {
    return {
      geometry: { preset: preset.presetId },
      ids: preset.ids,
      description: `${getGeometryPreset(preset.presetId).name}${note}`,
    };
  }
  const ids = placed.map((p) => (p ? keyId(p.hand, p.row, p.col) : null));
  const minX = Math.min(...keys.map((k) => k.x));
  const minY = Math.min(...keys.map((k) => k.y));
  const custom: GeometryKey[] = [];
  placed.forEach((p, i) => {
    if (!p) return;
    const k = keys[i];
    custom.push({
      id: keyId(p.hand, p.row, p.col),
      hand: p.hand,
      finger: p.row === 3 ? (p.hand === 'L' ? 'LT' : 'RT') : columnFinger(p.hand, p.col),
      row: p.row,
      col: p.col,
      x: Math.round((k.x - minX) * 100) / 100,
      y: Math.round((k.y - minY) * 100) / 100,
      w: k.w,
      h: k.h,
      rotation: k.r,
      home: p.row === 1,
      thumb: p.row === 3,
      inner: p.col === 5 && p.row !== 3,
    });
  });
  return {
    geometry: { custom, family: 'columnar', name },
    ids,
    description: `a board of its own, ${custom.length} keys${note}`,
  };
}

/**
 * A preset in cols+thumbs notation with its short columns centred — how someone describing the
 * keyboard to keymap-drawer would write it, and so the order keymap-drawer would list its keys in.
 */
function centredNotation(presetId: string): string {
  const g = getGeometryPreset(presetId);
  const counts = (hand: Hand) => {
    const cols = new Map<number, number>();
    for (const k of g.keys)
      if (k.hand === hand && k.row !== 3) cols.set(k.col, (cols.get(k.col) ?? 0) + 1);
    const order = [...cols.keys()].sort((a, b) => (hand === 'L' ? a - b : b - a));
    return order.map((c) => cols.get(c)).join('');
  };
  const thumbs = (hand: Hand) => g.keys.filter((k) => k.hand === hand && k.row === 3).length;
  const l = counts('L') + (thumbs('L') ? `+${thumbs('L')}` : '');
  const r = (thumbs('R') ? `${thumbs('R')}+` : '') + counts('R');
  return `${l} ${r}`;
}

/**
 * For each position, 1 where the file's first layer types a letter there, else 0: the rows a
 * board keeps of a taller keyboard are the ones with the letters.
 */
export function letterWeights(doc: KdDocument): number[] {
  return (doc.layers[0]?.keys ?? []).map((k) =>
    /^\p{L}$/u.test(symbolOf(k.tap)?.symbol ?? '') ? 1 : 0,
  );
}

/** A preset's keys in the order keymap-drawer lists a keyboard of that shape. */
export function presetOrder(presetId: string): string[] {
  const placed = placeKeys(cptKeys(centredNotation(presetId))).placed;
  return (matchPreset(placed, presetId)?.ids ?? []).filter((id): id is string => id !== null);
}

/**
 * Presets with this many keys, for a board the file only names. Only the columnar ones: the
 * row-staggered presets draw one space bar as two keys, so no keyboard's key count is theirs.
 */
export function presetsWithKeys(n: number): string[] {
  return GEOMETRY_PRESET_IDS.filter((id) => {
    const g = getGeometryPreset(id);
    return g.family === 'columnar' && g.keys.length === n;
  });
}

/** The board for a preset, laid over a file that only names its keyboard. */
export function boardFromPreset(presetId: string, positions: number): ResolvedBoard {
  const order = presetOrder(presetId);
  const g = getGeometryPreset(presetId);
  const ids = Array.from({ length: positions }, (_, i) => order[i] ?? null);
  const extra = positions - order.length;
  const note =
    extra > 0
      ? `; the last ${extra} positions have no key on it`
      : extra < 0
        ? `; ${-extra} of its keys get nothing from the file`
        : '';
  return { geometry: { preset: presetId }, ids, description: `${g.name}${note}` };
}
