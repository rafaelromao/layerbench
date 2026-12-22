import { DEFAULT_LANGUAGES } from '../../lang/profiles.js';
import { comboId, freeComboId } from '../../layout/edit.js';
import type { Binding, ComboDef, LayerDef, Layout } from '../../layout/types.js';
import { slugWords, unusedId } from '../../storage/ids.js';
import { type LegendContext, readLegend, STICKY_WORDS, TRANSPARENT } from './legends.js';
import type { ResolvedBoard } from './placing.js';
import { EMPTY_KEY } from './reading.js';
import { type KdCombo, type KdDocument, type KdKey, KeymapDrawerError } from './types.js';

// ------------------------------------------------------------------ the import

export interface ChosenLayer {
  /** The layer's name in the file. */
  source: string;
  name: string;
}

export interface KeymapDrawerImport {
  name: string;
  /** The layers to take, in the order to take them; the first becomes the base layer. */
  layers: ChosenLayer[];
  board: ResolvedBoard;
}

export interface LayerReport {
  name: string;
  keys: number;
  /** Keys whose legends it reads, whether or not the analysis simulates what they do. */
  read: number;
  /**
   * Legends it could not read in full: what it could not read goes, and a key with nothing left
   * is transparent. Keys it reads but the analysis does not simulate (Escape, an arrow, a
   * shortcut) are transparent too, but are not listed.
   */
  unread: string[];
}

export interface ImportReport {
  board: string;
  layers: LayerReport[];
  combos: { taken: number; skipped: string[] };
  notes: string[];
}

function sameKey(a: KdKey, b: KdKey): boolean {
  return (Object.keys(EMPTY_KEY) as (keyof KdKey)[]).every((f) => a[f] === b[f]);
}

/** keymap-drawer's trigger keys: the positions of those legends on the first layer that has all. */
function triggerPositions(doc: KdDocument, combo: KdCombo): number[] | null {
  const triggers = combo.triggers ?? [];
  const layers = combo.layers.length > 0 ? combo.layers : doc.layers.map((l) => l.name);
  for (const name of layers) {
    const layer = doc.layers.find((l) => l.name === name);
    if (!layer) continue;
    const at = triggers.map((t) => layer.keys.findIndex((k) => sameKey(k, t)));
    if (at.every((i) => i >= 0)) return at;
  }
  return null;
}

/** Build a layout from a keymap-drawer file: the chosen layers, on the chosen board. */
export function importKeymapDrawer(
  doc: KdDocument,
  opts: KeymapDrawerImport,
): { layout: Layout; report: ImportReport } {
  if (opts.layers.length === 0) throw new KeymapDrawerError('choose at least one layer');
  const notes: string[] = [];
  const taken = new Set<string>();
  const ids = opts.layers.map((l) => {
    const id = unusedId(slugWords(l.name) || 'layer', taken);
    taken.add(id);
    return id;
  });
  const ctx: LegendContext = { layers: new Map() };
  for (const l of doc.layers) ctx.layers.set(l.name.toLowerCase(), null);
  opts.layers.forEach((l, i) => {
    ctx.layers.set(l.source.toLowerCase(), ids[i]);
    ctx.layers.set(l.name.toLowerCase(), ids[i]);
  });

  const positions = opts.board.ids.length;
  const layers: LayerDef[] = [];
  const reports: LayerReport[] = [];
  const leftOut = (legend: string) =>
    legend.trim() !== '' && ctx.layers.get(legend.trim().toLowerCase()) === null;
  // The part of a key it could not read: its tap, or its hold where the tap was read or reaches a
  // layer left out, which is named nowhere.
  const unreadPart = (k: KdKey): string => {
    // A one-shot of what is no layer or modifier cannot be made, and drops the tap: the tap is
    // what was not read, not `sticky`. Any other word that goes leaves the tap typing.
    const sticky = STICKY_WORDS.has(k.hold.trim().toLowerCase());
    const alone = readLegend({ ...k, hold: '' }, ctx);
    const tapRead = !sticky && (leftOut(k.tap) || alone.kind === 'transparent' || alone.exact);
    const part = (tapRead ? k.hold : k.tap).trim();
    return part && !leftOut(part) ? part : '?';
  };
  let reachingLeftOut = 0;
  opts.layers.forEach((choice, li) => {
    const source = doc.layers.find((l) => l.name === choice.source);
    if (!source) throw new KeymapDrawerError(`there is no layer ${choice.source} in the file`);
    if (source.keys.length !== positions) {
      notes.push(
        `${choice.source} has ${source.keys.length} keys where the board has ${positions} positions; the keys were taken in order.`,
      );
    }
    // As a layer added in the editor: every key the layer does not set falls through.
    const bindings: Record<string, Binding> = li === 0 ? {} : { '*': TRANSPARENT };
    const report: LayerReport = { name: choice.name, keys: 0, read: 0, unread: [] };
    source.keys.forEach((k, i) => {
      const id = opts.board.ids[i];
      if (!id) return;
      report.keys++;
      const reading = readLegend(k, ctx);
      if (reading.kind === 'transparent') {
        // Left unset, as on a layer made in the editor: nothing on the base layer, the layer below
        // on another.
        report.read++;
        return;
      }
      if (leftOut(k.tap) || leftOut(k.hold)) reachingLeftOut++;
      const b = reading.binding;
      // What a key left unset already is, it is not set to.
      const unset = li === 0 ? b.kind === 'none' : b.kind === 'trans';
      if (!unset) bindings[id] = b;
      if (reading.exact) report.read++;
      else report.unread.push(unreadPart(k));
    });
    layers.push({ id: ids[li], name: choice.name, bindings });
    reports.push(report);
  });
  if (reachingLeftOut > 0) {
    notes.push(
      `${reachingLeftOut === 1 ? 'One key' : `${reachingLeftOut} keys`} reached a layer left out: the reach is dropped, and a key left with nothing to do is transparent.`,
    );
  }

  // The keys the analysis needs to know about: the one that types a space, and shift.
  const base = layers[0].bindings;
  const tapOf = (b: Binding | undefined): Binding | undefined =>
    b?.kind === 'lt' || b?.kind === 'hold_tap' ? b.tap : b;
  const allIds = opts.board.ids.filter((id): id is string => id !== null);
  const space =
    allIds.find((id) => {
      const t = tapOf(base[id]);
      return t?.kind === 'kp' && t.symbol === ' ';
    }) ??
    allIds.find((id) => /^[LR]\d$/.test(id)) ??
    allIds[0];
  if (
    !allIds.some(
      (id) =>
        tapOf(base[id])?.kind === 'kp' && (tapOf(base[id]) as { symbol?: string }).symbol === ' ',
    )
  ) {
    notes.push(
      'No key on the base layer types a space; the analysis takes the first thumb key as the space bar.',
    );
  }
  const shiftKey = allIds.find((id) => {
    const b = base[id];
    return (b?.kind === 'sk' || b?.kind === 'mod') && (b.mod === 'LSHIFT' || b.mod === 'RSHIFT');
  });

  const combos: ComboDef[] = [];
  const skipped: string[] = [];
  for (const c of doc.combos) {
    // Named by its legend, unless that names a layer left out, which is named nowhere.
    const label =
      leftOut(c.key.tap) || leftOut(c.key.hold)
        ? 'A combo reaching a layer left out'
        : c.key.tap || c.key.hold || '?';
    const at = c.positions ?? triggerPositions(doc, c);
    if (!at) {
      skipped.push(`${label}: its trigger keys are on no layer`);
      continue;
    }
    const keys = at.map((p) => opts.board.ids[p] ?? null);
    if (keys.some((k) => k === null) || keys.length < 2) {
      skipped.push(`${label}: on keys the board does not have`);
      continue;
    }
    const on = c.layers.map((n) => ctx.layers.get(n.toLowerCase()) ?? null);
    const layersOn = on.filter((id): id is string => id !== null);
    if (c.layers.length > 0 && layersOn.length === 0) {
      skipped.push(`${label}: only on layers left out`);
      continue;
    }
    // A combo cannot be transparent, in the editor or here.
    const reading = readLegend(c.key, ctx);
    if (reading.kind === 'transparent' || reading.binding.kind === 'trans') {
      skipped.push(`${label}: does nothing the analysis simulates`);
      continue;
    }
    const b = reading.binding;
    // Only a combo that types is read: one for a command is not something the analysis presses.
    if (b.kind !== 'kp' && b.kind !== 'macro' && b.kind !== 'dead_key') {
      skipped.push(`${label}: does not type`);
      continue;
    }
    // A combo drawn beside the key held to reach its layer, or typing what one of its own keys
    // types there, is a picture of that key and not a chord, and is left off that layer.
    const picture = (id: string): boolean => {
      const li = ids.indexOf(id);
      const drawn = doc.layers.find((l) => l.name === opts.layers[li].source)?.keys ?? [];
      return at.some((p, n) => {
        if (drawn[p]?.type === 'held') return true;
        const there = tapOf(layers[li].bindings[keys[n] as string]);
        return there?.kind === 'kp' && b.kind === 'kp' && there.symbol === b.symbol;
      });
    };
    const works = (layersOn.length > 0 ? layersOn : [...ids]).filter((id) => !picture(id));
    if (works.length === 0) {
      skipped.push(`${label}: a key drawn beside its layer's key, not a chord`);
      continue;
    }
    // As the editor adds a combo: on the layers it works on (every one, where the file names
    // none), with the editor's timing.
    combos.push({
      id: freeComboId(keys as string[], combos.map(comboId)),
      keys: keys as string[],
      binding: b,
      layers: works,
      timeoutMs: 50,
      slowRelease: false,
    });
  }

  const layout: Layout = {
    format: 'layerbench/layout@1',
    name: opts.name,
    hostLocale: 'symbols',
    geometry: opts.board.geometry,
    keys: {
      space,
      ...(shiftKey
        ? { shift: { key: shiftKey, kind: base[shiftKey]?.kind === 'sk' ? 'sk' : 'hold' } }
        : {}),
    },
    layers,
    ...(combos.length > 0 ? { combos } : {}),
    // A keymap states no language: the layout is for English, as one made with New layout is.
    languages: [...DEFAULT_LANGUAGES],
  };
  return {
    layout,
    report: {
      board: opts.board.description,
      layers: reports,
      combos: { taken: combos.length, skipped },
      notes,
    },
  };
}
