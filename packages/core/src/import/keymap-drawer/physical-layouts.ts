import { lookUp } from './reading.js';
import { type KdOrtho, KeymapDrawerError } from './types.js';

// ------------------------------------------------------------------ physical layouts

/** A key of a physical layout, in keymap-drawer's order, with its centre in key units. */
export interface PhysicalKey {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  /** Which half of a split board it belongs to, when the layout says. */
  part: number | null;
  /** Whether it is a thumb key, when the layout says. */
  thumb: boolean | null;
}

const SPLIT_GAP = 1;

/** keymap-drawer's `OrthoLayout.generate`, with keys a unit wide and a unit apart. */
export function orthoKeys(o: KdOrtho): PhysicalKey[] {
  const special = typeof o.thumbs !== 'number';
  const nrows = special ? o.rows - 1 : o.rows;
  const ncols = o.columns;
  const key = (x: number, y: number, part: number | null, thumb: boolean, w = 1): PhysicalKey => ({
    x: x + w / 2,
    y: y + 0.5,
    w,
    h: 1,
    r: 0,
    part,
    thumb,
  });
  const row = (x: number, y: number, n: number, part: number | null, thumb: boolean) =>
    Array.from({ length: n }, (_, i) => key(x + i, y, part, thumb));

  const keys: PhysicalKey[] = [];
  for (let r = 0; r < nrows; r++) {
    const rowKeys = row(0, r, ncols, o.split ? 0 : null, false);
    if (o.split) rowKeys.push(...row(ncols + SPLIT_GAP, r, ncols, 1, false));
    const half = Math.floor(rowKeys.length / 2);
    const drop = [...(o.dropPinky ? [0, -1] : []), ...(o.dropInner ? [half - 1, half] : [])];
    for (const c of [...drop].reverse()) {
      const at = c < 0 ? rowKeys.length + c : c;
      if (r < nrows - 1) rowKeys[at] = { ...rowKeys[at], y: rowKeys[at].y + 0.5 };
      else rowKeys.splice(at, 1);
    }
    keys.push(...rowKeys);
  }
  if (!o.thumbs) return keys;
  const y = nrows;
  if (typeof o.thumbs === 'number') {
    keys.push(...row(ncols - o.thumbs, y, o.thumbs, o.split ? 0 : null, true));
    keys.push(...row(ncols + SPLIT_GAP, y, o.thumbs, o.split ? 1 : null, true));
  } else if (o.thumbs === 'MIT') {
    const side = Math.floor(ncols / 2) - 1;
    keys.push(...row(0, y, side, null, true));
    keys.push(key(ncols / 2 - 1, y, null, true, 2));
    keys.push(...row(ncols / 2 + 1, y, side, null, true));
  } else {
    const side = Math.floor(ncols / 2) - 2;
    keys.push(...row(0, y, side, null, true));
    keys.push(key(ncols / 2 - 2, y, null, true, 2));
    keys.push(key(ncols / 2, y, null, true, 2));
    keys.push(...row(ncols / 2 + 2, y, side, null, true));
  }
  return keys;
}

const CPT_COL = /\d[v^ud]*/g;
const CPT_PART =
  /^(?:(?<al>(?:\d[v^ud]*){2,})(?:\+(?<tl>\d[><lr]*))?|(?:(?<tr>\d[><lr]*)\+)?(?<ar>(?:\d[v^ud]*){2,}))$/;

function count(s: string, chars: string): number {
  let n = 0;
  for (const c of s.slice(1)) if (chars.includes(c)) n++;
  return n;
}

/** keymap-drawer's `CPTLayout.generate`: `33333+2 2+33333` and the like. */
export function cptKeys(spec: string): PhysicalKey[] {
  const parts = spec.split(/[ _]+/).filter(Boolean);
  const matches = parts.map((p) => CPT_PART.exec(p)?.groups);
  if (parts.length === 0 || matches.some((m) => m === undefined)) {
    throw new KeymapDrawerError(
      `cols_thumbs_notation "${spec}" does not read as columns and thumbs`,
    );
  }
  const groups = matches as Record<string, string | undefined>[];
  const maxRows = Math.max(
    ...groups.flatMap((g) => [...(g.al ?? g.ar ?? '')].filter((c) => /\d/.test(c)).map(Number)),
  );
  type Pt = { x: number; y: number; thumb: boolean };
  const placed: { key: Pt; part: number }[] = [];
  let offset = 0;
  const offsets: number[] = [];
  groups.forEach((g, part) => {
    const cols = (g.al ?? g.ar ?? '').match(CPT_COL) ?? [];
    const keys: Pt[] = [];
    cols.forEach((c, x) => {
      const n = Number(c[0]);
      const shift = count(c, 'vd') - count(c, '^u');
      const top = (maxRows - n + shift) / 2;
      for (let i = 0; i < n; i++) keys.push({ x, y: top + i, thumb: false });
    });
    const t = g.tl ?? g.tr;
    if (t) {
      const n = Number(t[0]);
      const shift = count(t, '>r') - count(t, '<l');
      const left = (g.tl !== undefined ? cols.length - n : 0) + shift / 2;
      for (let i = 0; i < n; i++) keys.push({ x: left + i, y: maxRows, thumb: true });
    }
    const minX = Math.min(...keys.map((k) => k.x));
    const minY = Math.min(...keys.map((k) => k.y));
    const shifted = keys.map((k) => ({ ...k, x: k.x - minX, y: k.y - minY }));
    offsets.push(offset);
    offset += Math.max(...shifted.map((k) => k.x)) + 1;
    for (const key of shifted) placed.push({ key, part });
  });
  placed.sort(
    (a, b) =>
      Math.trunc(a.key.y) - Math.trunc(b.key.y) ||
      a.part - b.part ||
      Math.trunc(a.key.x) - Math.trunc(b.key.x),
  );
  const split = groups.length > 1;
  return placed.map(({ key, part }) => ({
    x: key.x + 0.5 + offsets[part] + part * SPLIT_GAP,
    y: key.y + 0.5,
    w: 1,
    h: 1,
    r: 0,
    part: split ? part : null,
    thumb: key.thumb,
  }));
}

/** A QMK `info.json`: the keys of one of its layouts, in the order the file lists them. */
export function qmkInfoKeys(
  info: unknown,
  layoutName?: string,
): { keys: PhysicalKey[]; name: string } {
  const layouts = (info as { layouts?: Record<string, { layout?: unknown[] }> } | null)?.layouts;
  if (!layouts || typeof layouts !== 'object') {
    throw new KeymapDrawerError('not a QMK info.json: it has no `layouts`');
  }
  const names = Object.keys(layouts);
  const name = layoutName && lookUp(layouts, layoutName) ? layoutName : names[0];
  const list = layouts[name]?.layout;
  if (!Array.isArray(list) || list.length === 0) {
    throw new KeymapDrawerError(`layout ${name} in the info.json has no keys`);
  }
  const keys = list.map((k) => {
    const o = k as Record<string, number | undefined>;
    const w = o.w ?? 1;
    const h = o.h ?? 1;
    let x = (o.x ?? 0) + w / 2;
    let y = (o.y ?? 0) + h / 2;
    const r = o.r ?? 0;
    if (r !== 0) {
      const rx = o.rx ?? o.x ?? 0;
      const ry = o.ry ?? o.y ?? 0;
      const a = (r * Math.PI) / 180;
      const dx = x - rx;
      const dy = y - ry;
      x = rx + dx * Math.cos(a) - dy * Math.sin(a);
      y = ry + dx * Math.sin(a) + dy * Math.cos(a);
    }
    return { x, y, w, h, r, part: null, thumb: null };
  });
  return { keys, name };
}
