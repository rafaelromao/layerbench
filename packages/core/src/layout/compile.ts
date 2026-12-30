import { applyFingering, getGeometryPreset } from '../geometry/presets.js';
import type { Finger, Geometry, GeometryKey, Hand } from '../geometry/types.js';
import { US_SHIFT_PAIRS } from '../host/locale.js';
import { enumerateProducers, type Producer } from '../sim/producers.js';
import { shiftKeysOffered } from './parts.js';
import { DOUBLED_WAYS, declaredWays, SHIFT_WAYS } from './rules.js';
import type {
  BehaviorDefaults,
  Binding,
  DoubledWay,
  HostLocale,
  LayerColor,
  Layout,
  Mod,
  ShiftWay,
} from './types.js';

export interface CompiledLayer {
  idx: number;
  id: string;
  name: string;
  /** The colour the layer chose, if it chose one. */
  color?: LayerColor;
  /** Binding per position index (physical keys only). Refs resolved, `*` default applied. */
  bindings: Binding[];
  explicit: boolean[];
}

export interface CompiledCombo {
  idx: number;
  id: string;
  keys: number[];
  binding: Binding;
  /** Bitmask of layers where the combo fires, or null for all layers. */
  layerMask: number | null;
  /** `command` combos are not pressed by the analysis. */
  role: 'typing' | 'command';
  /** Virtual position index used in the key stream for this chord. */
  pos: number;
}

/** Physical key or chord virtual position. */
export interface PositionInfo {
  idx: number;
  id: string;
  key: GeometryKey | null;
  /** Member key indices (single element for physical keys). */
  members: number[];
  hand: Hand | 'both';
  fingers: Finger[];
  x: number;
  y: number;
  row: number;
  col: number;
  thumb: boolean;
  home: boolean;
  inner: boolean;
}

export interface ResolvedBehaviorDefaults {
  sl: { quickRelease: boolean; ignoreModifiers: boolean; releaseAfterMs: number };
  sk: { quickRelease: boolean; ignoreModifiers: boolean; releaseAfterMs: number };
}

export interface CompiledLayout {
  /** The authored document. Hashing, storage and share links use this. */
  layout: Layout;
  geometry: Geometry;
  keys: GeometryKey[];
  positions: PositionInfo[];
  keyIndex: Map<string, number>;
  layers: CompiledLayer[];
  layerIndex: Map<string, number>;
  combos: CompiledCombo[];
  conditionalLayers: { ifMask: number; then: number }[];
  spaceKey: number;
  shiftKey: { key: number; kind: 'sk' | 'hold' } | null;
  /**
   * The ways a capital is typed that the layout declared in `typingRules`, those on, in the order
   * they are tried; null when it left it to its shift key's kind.
   */
  shiftWays: ShiftWay[] | null;
  /** The same for a doubled letter: null when the layout left it to its `repeatPolicy`. */
  doubledWays: DoubledWay[] | null;
  hostLocale: HostLocale;
  /**
   * The US Shift pairs (plain -> shifted) a layout relies on, empty unless it is written in
   * symbols and has a Shift; a pair the layout already types whatever came before is not among them.
   */
  shiftPairs: ReadonlyMap<string, string>;
  behaviorDefaults: ResolvedBehaviorDefaults;
  /** Bitmask of layers that are `then` layers of conditional layers. */
  conditionalThenMask: number;
  errors: string[];
  warnings: string[];
}

export class LayoutCompileError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join('\n'));
  }
}

/**
 * How deep the editor lets macros hold macros: a macro in a macro in a macro. A layout written
 * otherwise still loads; the simulator follows bindings as deep as it can and stops past that.
 */
export const MAX_MACRO_NESTING = 3;

/**
 * What is wrong with a binding that no part of the layout can run: a macro that holds itself,
 * however deep (a layout built in code can; a document cannot). Null when nothing is. Checked
 * before anything walks the binding, since a binding that holds itself would never end.
 */
export function bindingFault(b: Binding): string | null {
  const path = new Set<object>();
  const walk = (x: Binding): string | null => {
    if (path.has(x)) return 'a macro contains itself';
    path.add(x);
    try {
      for (const part of bindingParts(x)) {
        const fault = walk(part);
        if (fault) return fault;
      }
      return null;
    } finally {
      path.delete(x);
    }
  };
  return walk(b);
}

/** Every binding a binding holds: its parts, branches, taps and steps. */
export function bindingParts(b: Binding): Binding[] {
  switch (b.kind) {
    case 'lt':
      return [b.tap];
    case 'hold_tap':
      return [b.tap, b.hold];
    case 'mod_morph':
      return [b.default, b.morphed];
    case 'layer_morph':
      return [b.active, b.inactive];
    case 'sentence_morph':
      return [b.default, b.pending];
    case 'tap_dance':
      return b.bindings;
    case 'macro':
      return [...(b.steps ?? []), ...(b.then ?? [])];
    case 'adaptive':
      return [...(b.default ? [b.default] : []), ...(b.triggers ?? []).map((t) => t.binding)];
    default:
      return [];
  }
}

function applyDefaults(b: Binding, defaults: ResolvedBehaviorDefaults): Binding {
  const walk = (x: Binding): Binding => {
    switch (x.kind) {
      case 'sl':
        return {
          ...x,
          quickRelease: x.quickRelease ?? defaults.sl.quickRelease,
          ignoreModifiers: x.ignoreModifiers ?? defaults.sl.ignoreModifiers,
          releaseAfterMs: x.releaseAfterMs ?? defaults.sl.releaseAfterMs,
        };
      case 'sk':
        return {
          ...x,
          quickRelease: x.quickRelease ?? defaults.sk.quickRelease,
          ignoreModifiers: x.ignoreModifiers ?? defaults.sk.ignoreModifiers,
          releaseAfterMs: x.releaseAfterMs ?? defaults.sk.releaseAfterMs,
        };
      case 'lt':
        return { ...x, tap: walk(x.tap) };
      case 'hold_tap':
        return { ...x, tap: walk(x.tap), hold: walk(x.hold) };
      case 'mod_morph':
        return { ...x, default: walk(x.default), morphed: walk(x.morphed) };
      case 'layer_morph':
        return { ...x, active: walk(x.active), inactive: walk(x.inactive) };
      case 'sentence_morph':
        return { ...x, default: walk(x.default), pending: walk(x.pending) };
      case 'tap_dance':
        return { ...x, bindings: x.bindings.map(walk) };
      case 'macro':
        return { ...x, steps: x.steps?.map(walk), then: x.then?.map(walk) };
      case 'adaptive':
        return {
          ...x,
          default: x.default ? walk(x.default) : undefined,
          triggers: x.triggers?.map((t) => ({
            afterAny: t.afterAny,
            afterTags: t.afterTags,
            binding: walk(t.binding),
          })),
        };
      default:
        return x;
    }
  };
  return walk(b);
}

/**
 * Collect every layer id referenced by a binding (for validation). The layers a layer morph only
 * tests are among them, unless `tested` is false: the morph reads them, it does not bring them on.
 */
export function referencedLayers(
  b: Binding,
  out: Set<string> = new Set(),
  tested = true,
): Set<string> {
  switch (b.kind) {
    case 'mo':
    case 'sl':
    case 'tog':
    case 'to':
    case 'auto_layer':
      out.add(b.layer);
      break;
    case 'lt':
      out.add(b.layer);
      referencedLayers(b.tap, out, tested);
      break;
    case 'hold_tap':
      referencedLayers(b.tap, out, tested);
      referencedLayers(b.hold, out, tested);
      break;
    case 'mod_morph':
      referencedLayers(b.default, out, tested);
      referencedLayers(b.morphed, out, tested);
      break;
    case 'layer_morph':
      if (tested) for (const l of b.layers) out.add(l);
      referencedLayers(b.active, out, tested);
      referencedLayers(b.inactive, out, tested);
      break;
    case 'sentence_morph':
      referencedLayers(b.default, out, tested);
      referencedLayers(b.pending, out, tested);
      break;
    case 'tap_dance':
      for (const x of b.bindings) referencedLayers(x, out, tested);
      break;
    case 'macro':
      for (const x of b.steps ?? []) referencedLayers(x, out, tested);
      for (const x of b.then ?? []) referencedLayers(x, out, tested);
      break;
    case 'adaptive':
      if (b.default) referencedLayers(b.default, out, tested);
      for (const t of b.triggers ?? []) referencedLayers(t.binding, out, tested);
      break;
    default:
      break;
  }
  return out;
}

/** Start at the base. A cycle of layer keys with no way in never adds a layer. */
export function reachableLayers(layout: Layout): Set<string> {
  const reached = new Set([layout.layers[0].id]);
  const conditions = layout.conditionalLayers ?? [];
  const conditional = new Set(conditions.map((c) => c.then));
  const follow = (b: Binding) => {
    for (const id of referencedLayers(b, new Set(), false))
      if (!conditional.has(id)) reached.add(id);
  };
  for (const id of reached) {
    const layer = layout.layers.find((l) => l.id === id);
    if (layer) Object.values(layer.bindings).forEach(follow);
    for (const c of layout.combos ?? []) if (!c.layers || c.layers.includes(id)) follow(c.binding);
    for (const c of conditions) if (c.if.every((x) => reached.has(x))) reached.add(c.then);
  }
  return reached;
}

function resolveDefaults(d: BehaviorDefaults | undefined): ResolvedBehaviorDefaults {
  return {
    sl: {
      quickRelease: d?.sl?.quickRelease ?? true,
      ignoreModifiers: d?.sl?.ignoreModifiers ?? false,
      releaseAfterMs: d?.sl?.releaseAfterMs ?? 1000,
    },
    sk: {
      quickRelease: d?.sk?.quickRelease ?? false,
      ignoreModifiers: d?.sk?.ignoreModifiers ?? true,
      releaseAfterMs: d?.sk?.releaseAfterMs ?? 1000,
    },
  };
}

export function buildGeometry(layout: Layout): Geometry {
  let g: Geometry;
  if ('preset' in layout.geometry) {
    const offsets: Record<number, number> = {};
    for (const [k, v] of Object.entries(layout.geometry.columnOffsets ?? {}))
      offsets[Number(k)] = v;
    g = getGeometryPreset(layout.geometry.preset, offsets);
  } else {
    const keys = layout.geometry.custom.map((k) => ({ ...k }));
    const offset = keys.some((k) => k.row === -1) ? 1 : 0;
    const rows: string[][] = Array.from({ length: 3 + offset }, () => []);
    const thumbs: string[] = [];
    const sorted = [...keys].sort((a, b) => a.x - b.x);
    for (const k of sorted) {
      if (k.row === 3) thumbs.push(k.id);
      else rows[k.row + offset].push(k.id);
    }
    g = {
      id: 'custom',
      name: layout.geometry.name ?? 'Custom geometry',
      family: layout.geometry.family ?? 'columnar',
      keys,
      supportsAngleMod: layout.geometry.family === 'rowstagger',
      textRows: rows,
      textThumbs: thumbs,
    };
  }
  return applyFingering(g, layout.fingering ?? 'standard');
}

export function compileLayout(authored: Layout): CompiledLayout {
  const errors: string[] = [];
  const warnings: string[] = [];
  const layout = authored;
  const geometry = buildGeometry(layout);
  const keys = geometry.keys;
  const keyIndex = new Map<string, number>();
  keys.forEach((k, i) => {
    keyIndex.set(k.id, i);
  });

  const layerIndex = new Map<string, number>();
  layout.layers.forEach((l, i) => {
    if (layerIndex.has(l.id)) errors.push(`Duplicate layer id: ${l.id}`);
    layerIndex.set(l.id, i);
  });
  if (layout.layers.length > 32) errors.push('At most 32 layers are supported');

  const defaults = resolveDefaults(layout.behaviorDefaults);
  /** A binding as the layout runs it; one that cannot run is told, and does nothing. */
  const prep = (b: Binding, where: string): Binding => {
    const fault = bindingFault(b);
    if (fault === null) return applyDefaults(b, defaults);
    errors.push(`${where}: ${fault}`);
    return { kind: 'none' };
  };

  const layers: CompiledLayer[] = layout.layers.map((l, idx) => {
    const fallback: Binding = l.bindings['*']
      ? prep(l.bindings['*'], `Layer ${l.id}, every key`)
      : idx === 0
        ? { kind: 'none' }
        : { kind: 'trans' };
    const bindings: Binding[] = keys.map(() => fallback);
    const explicit: boolean[] = keys.map(() => false);
    for (const [keyId, b] of Object.entries(l.bindings)) {
      if (keyId === '*') continue;
      const ki = keyIndex.get(keyId);
      if (ki === undefined) {
        errors.push(`Layer ${l.id}: unknown key id ${keyId}`);
        continue;
      }
      bindings[ki] = prep(b, `Layer ${l.id}, key ${keyId}`);
      explicit[ki] = true;
    }
    for (const b of bindings) {
      for (const ref of referencedLayers(b)) {
        if (!layerIndex.has(ref))
          errors.push(`Layer ${l.id}: binding references unknown layer ${ref}`);
      }
    }
    return {
      idx,
      id: l.id,
      name: l.name ?? l.id,
      ...(l.color ? { color: l.color } : {}),
      bindings,
      explicit,
    };
  });

  const positions: PositionInfo[] = keys.map((k, idx) => ({
    idx,
    id: k.id,
    key: k,
    members: [idx],
    hand: k.hand,
    fingers: [k.finger],
    x: k.x,
    y: k.y,
    row: k.row,
    col: k.col,
    thumb: k.thumb,
    home: k.home,
    inner: k.inner,
  }));

  const combos: CompiledCombo[] = (layout.combos ?? []).map((c, idx) => {
    const memberIdx: number[] = [];
    for (const kid of c.keys) {
      const ki = keyIndex.get(kid);
      if (ki === undefined) errors.push(`Combo ${c.id ?? idx}: unknown key id ${kid}`);
      else memberIdx.push(ki);
    }
    let layerMask: number | null = null;
    if (c.layers) {
      layerMask = 0;
      for (const lid of c.layers) {
        const li = layerIndex.get(lid);
        if (li === undefined) errors.push(`Combo ${c.id ?? idx}: unknown layer ${lid}`);
        else layerMask |= 1 << li;
      }
    }
    const binding = prep(c.binding, `Combo ${c.id ?? idx}`);
    const memberKeys = memberIdx.map((i) => keys[i]);
    const hands = new Set(memberKeys.map((k) => k.hand));
    const pos = positions.length;
    positions.push({
      idx: pos,
      id: `combo:${c.id ?? `combo${idx}`}`,
      key: null,
      members: memberIdx,
      hand: hands.size === 1 ? memberKeys[0].hand : 'both',
      fingers: [...new Set(memberKeys.map((k) => k.finger))],
      x: memberKeys.reduce((s, k) => s + k.x, 0) / Math.max(1, memberKeys.length),
      y: memberKeys.reduce((s, k) => s + k.y, 0) / Math.max(1, memberKeys.length),
      row: memberKeys.length
        ? Math.round(memberKeys.reduce((s, k) => s + k.row, 0) / memberKeys.length)
        : 1,
      col: memberKeys.length
        ? Math.round(memberKeys.reduce((s, k) => s + k.col, 0) / memberKeys.length)
        : 3,
      thumb: memberKeys.every((k) => k.thumb),
      home: memberKeys.every((k) => k.home),
      inner: memberKeys.some((k) => k.inner),
    });
    return {
      idx,
      id: c.id ?? `combo${idx}`,
      keys: memberIdx,
      binding,
      layerMask,
      role: c.role ?? 'typing',
      pos,
    };
  });

  const conditionalLayers = (layout.conditionalLayers ?? []).map((c) => {
    let ifMask = 0;
    for (const lid of c.if) {
      const li = layerIndex.get(lid);
      if (li === undefined) errors.push(`Conditional layer: unknown layer ${lid}`);
      else ifMask |= 1 << li;
    }
    const then = layerIndex.get(c.then);
    if (then === undefined) errors.push(`Conditional layer: unknown then-layer ${c.then}`);
    return { ifMask, then: then ?? 0 };
  });
  let conditionalThenMask = 0;
  for (const c of conditionalLayers) conditionalThenMask |= 1 << c.then;

  const spaceKey = keyIndex.get(layout.keys.space);
  if (spaceKey === undefined) errors.push(`Unknown space key: ${layout.keys.space}`);
  let shiftKey: CompiledLayout['shiftKey'] = null;
  if (layout.keys.shift) {
    const si = keyIndex.get(layout.keys.shift.key);
    if (si === undefined) errors.push(`Unknown shift key: ${layout.keys.shift.key}`);
    else shiftKey = { key: si, kind: layout.keys.shift.kind };
  }

  if (errors.length) throw new LayoutCompileError(dedupe(errors));

  const compiled: CompiledLayout = {
    layout: authored,
    geometry,
    keys,
    positions,
    keyIndex,
    layers,
    layerIndex,
    combos,
    conditionalLayers,
    spaceKey: spaceKey ?? 0,
    shiftKey,
    shiftWays: declaredWays(layout.typingRules?.shift, SHIFT_WAYS),
    doubledWays: declaredWays(layout.typingRules?.doubledLetters, DOUBLED_WAYS),
    hostLocale: layout.hostLocale ?? 'symbols',
    shiftPairs: new Map(),
    behaviorDefaults: defaults,
    conditionalThenMask,
    errors,
    warnings,
  };
  if ((layout.hostLocale ?? 'symbols') === 'symbols' && shiftKeysOffered(layout) > 0)
    compiled.shiftPairs = untypedPairs(compiled);
  return compiled;
}

/**
 * The US Shift pairs a layout relies on: those whose character it does not already type whatever
 * came before, with no modifier but either Shift, on a key or combo it can reach. One typed only
 * after something else, as by an adaptive key, keeps its pair, which the analysis tries last.
 */
function untypedPairs(compiled: CompiledLayout): ReadonlyMap<string, string> {
  const reached = reachableLayers(compiled.layout);
  const { bySymbol } = enumerateProducers(compiled, 'model');
  // Either Shift is the one modifier known to be had here; a way that needs another may not work.
  const eitherShift = (choice: readonly Mod[]) =>
    choice.includes('LSHIFT') && choice.includes('RSHIFT');
  const alwaysTypes = (p: Producer): boolean =>
    !p.dynamic &&
    [...(p.mods ?? []), ...(p.deadMods ?? [])].every(eitherShift) &&
    !p.afterAny?.length &&
    !p.afterTags?.length &&
    p.steps.every((s) => {
      if (s.combo === undefined) return reached.has(compiled.layers[s.layer ?? 0].id);
      const mask = compiled.combos[s.combo].layerMask;
      return (
        mask === null ||
        compiled.layers.some((l) => reached.has(l.id) && (mask & (1 << l.idx)) !== 0)
      );
    });
  const pairs = new Map<string, string>();
  for (const [plain, shifted] of US_SHIFT_PAIRS)
    if (!bySymbol.get(shifted)?.some(alwaysTypes)) pairs.set(plain, shifted);
  return pairs;
}

export function modsOf(list: Iterable<Mod>): Set<Mod> {
  return new Set(list);
}

/** What was thrown, as text for a person: an error's message, or anything else as it reads. */
export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Compile without throwing: returns the accumulated errors instead. */
export function safeCompile(
  layout: Layout,
): { ok: true; compiled: CompiledLayout } | { ok: false; errors: string[] } {
  try {
    return { ok: true, compiled: compileLayout(layout) };
  } catch (e) {
    if (e instanceof LayoutCompileError) return { ok: false, errors: e.errors };
    return { ok: false, errors: [messageOf(e)] };
  }
}

function dedupe(errors: string[]): string[] {
  return [...new Set(errors)];
}
