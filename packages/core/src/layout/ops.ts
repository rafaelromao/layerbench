import { slugWords, unusedId } from '../storage/ids.js';
import { referencedLayers } from './compile.js';
import type { Binding, ComboDef, Layout } from './types.js';

/**
 * The binding a key carries on one layer *as authored*. A key with no entry of its own returns
 * `undefined` even though the compiled layer shows it as `trans` (or `none` on the base layer):
 * the difference is exactly what these operations have to preserve.
 */
export function keyBinding(layout: Layout, layerIdx: number, keyId: string): Binding | undefined {
  return layout.layers[layerIdx]?.bindings[keyId];
}

/**
 * Put a binding on a key, or take its binding away with `undefined`. Removing the entry rather
 * than writing a `trans` is what keeps an implicit key implicit, so an upper layer goes on falling
 * through to the one below it.
 */
export function setKeyBinding(
  layout: Layout,
  layerIdx: number,
  keyId: string,
  binding: Binding | undefined,
): Layout {
  const layer = layout.layers[layerIdx];
  if (!layer) return layout;
  const bindings: Record<string, Binding> = { ...layer.bindings };
  if (binding === undefined) delete bindings[keyId];
  else bindings[keyId] = binding;
  const layers = layout.layers.map((l, i) => (i === layerIdx ? { ...l, bindings } : l));
  return { ...layout, layers };
}

/**
 * What a key with no binding of its own does on a layer: the layer's `*`, else Nothing on the base
 * and Transparent above.
 */
export function layerDefault(layout: Layout, layerIdx: number): Binding {
  return (
    layout.layers[layerIdx]?.bindings['*'] ??
    (layerIdx === 0 ? { kind: 'none' } : { kind: 'trans' })
  );
}

/**
 * What a key takes along to another layer: its own binding. A key with none takes what it does on
 * its layer, the layer's default, written out, since at another place on another layer having no
 * binding would mean something else; but stays implicit where that layer's default is the same.
 * Transparent taken to the base is Nothing, as Delete makes a key there: nothing lies below the
 * base to show through. On one layer it is the binding as written, an implicit key staying implicit.
 */
function carried(
  layout: Layout,
  fromIdx: number,
  keyId: string,
  toIdx: number,
): Binding | undefined {
  const own = keyBinding(layout, fromIdx, keyId);
  if (fromIdx === toIdx) return own;
  const onto = (b: Binding): Binding => (toIdx === 0 && b.kind === 'trans' ? { kind: 'none' } : b);
  if (own !== undefined) return onto(own);
  const there = onto(layerDefault(layout, fromIdx));
  return JSON.stringify(there) === JSON.stringify(layerDefault(layout, toIdx)) ? undefined : there;
}

/**
 * Exchange the bindings of two keys, on one layer or `from` on `layerIdx` with `to` on `toIdx`. On
 * one layer a key with no explicit binding stays implicit, so swapping an explicit key with an
 * implicit one moves the binding rather than duplicating it; across layers each takes what
 * `carried` gives it.
 */
export function swapKeys(
  layout: Layout,
  layerIdx: number,
  from: string,
  to: string,
  toIdx = layerIdx,
): Layout {
  if (!layout.layers[layerIdx] || !layout.layers[toIdx]) return layout;
  if (layerIdx === toIdx && from === to) return layout;
  const a = carried(layout, layerIdx, from, toIdx);
  const b = carried(layout, toIdx, to, layerIdx);
  return setKeyBinding(setKeyBinding(layout, layerIdx, from, b), toIdx, to, a);
}

/**
 * Put what `from` carries onto `to`, on the same layer or on `toIdx`, leaving `from` as it was.
 * Overwrites whatever `to` held. An adaptive key copied this way is a copy of its own, edited apart
 * from the one it came from.
 */
export function copyKey(
  layout: Layout,
  layerIdx: number,
  from: string,
  to: string,
  toIdx = layerIdx,
): Layout {
  if (!layout.layers[layerIdx] || !layout.layers[toIdx]) return layout;
  if (layerIdx === toIdx && from === to) return layout;
  return setKeyBinding(layout, toIdx, to, carried(layout, layerIdx, from, toIdx));
}

/**
 * Send a key's binding to the same position on another layer. Moving clears the source, which is
 * what makes sending a key to a layer feel like moving it there rather than duplicating it.
 */
export function sendKeyToLayer(
  layout: Layout,
  fromLayerIdx: number,
  toLayerIdx: number,
  keyId: string,
  mode: 'copy' | 'move',
): Layout {
  if (fromLayerIdx === toLayerIdx) return layout;
  const source = layout.layers[fromLayerIdx];
  const target = layout.layers[toLayerIdx];
  if (!source || !target) return layout;
  const binding = keyBinding(layout, fromLayerIdx, keyId);
  const sent = setKeyBinding(layout, toLayerIdx, keyId, binding);
  return mode === 'move' ? setKeyBinding(sent, fromLayerIdx, keyId, undefined) : sent;
}

/**
 * Move a layer to another place in the list. Layers are referred to by id everywhere, so nothing
 * else in the document changes — only which layer wins when two are on at once, which is the one
 * further down the list, as in ZMK. The base layer is what every key falls back to and stays first.
 */
export function moveLayer(layout: Layout, from: number, to: number): Layout {
  const n = layout.layers.length;
  if (from === to || from < 1 || to < 1 || from >= n || to >= n) return layout;
  const layers = [...layout.layers];
  const [moved] = layers.splice(from, 1);
  layers.splice(to, 0, moved);
  return { ...layout, layers };
}

/**
 * A copy of a layer, placed right after it under an id and a name of its own. A copy of the base
 * layer becomes an upper layer, where a key with no binding would fall through instead of doing
 * nothing; it is given the base layer's meaning explicitly, so the copy does what the original did.
 */
export function duplicateLayer(
  layout: Layout,
  layerIdx: number,
): { layout: Layout; id: string } | null {
  const layer = layout.layers[layerIdx];
  if (!layer) return null;
  const name = `${layer.name ?? layer.id} copy`;
  const id = unusedId(slugWords(name) || 'layer', new Set(layout.layers.map((l) => l.id)));
  const bindings: Record<string, Binding> =
    layerIdx === 0 && layer.bindings['*'] === undefined
      ? { '*': { kind: 'none' }, ...layer.bindings }
      : { ...layer.bindings };
  const copy = { id, name, bindings };
  const layers = [...layout.layers];
  layers.splice(layerIdx + 1, 0, copy);
  return { layout: { ...layout, layers }, id };
}

/**
 * Everything that still takes a typist to a layer: keys and combos whose binding reaches it — an
 * adaptive key's branch included, since it is part of its key's binding. A layer cannot go while
 * any of these would be left pointing at nothing, and which of them should change instead is the
 * author's call, not something to guess. A layer morph that only tests the layer is among them,
 * unless `tested` is false, for what brings the layer on.
 */
export function layerReachedFrom(
  layout: Layout,
  layerId: string,
  { tested = true }: { tested?: boolean } = {},
): string[] {
  const reaches = (b: Binding | undefined) =>
    b !== undefined && referencedLayers(b, new Set(), tested).has(layerId);
  const out: string[] = [];
  for (const l of layout.layers) {
    if (l.id === layerId) continue;
    for (const [keyId, b] of Object.entries(l.bindings)) {
      if (reaches(b)) out.push(`${l.name ?? l.id} ${keyId === '*' ? '(unlisted keys)' : keyId}`);
    }
  }
  for (const c of layout.combos ?? []) {
    if (reaches(c.binding)) out.push(`combo ${c.keys.join('+')}`);
  }
  return out;
}

/**
 * Take a layer out, with what only makes sense while it exists: combos that fire only there, the
 * features turned on for it, the typing paths that name its keys, how it is reached. Anything that
 * still *reaches* it is left to `layerReachedFrom` to report first — this does not rewrite keys.
 */
export function removeLayer(layout: Layout, layerId: string): Layout {
  if (layout.layers[0]?.id === layerId || !layout.layers.some((l) => l.id === layerId)) {
    return layout;
  }
  const next: Layout = { ...layout, layers: layout.layers.filter((l) => l.id !== layerId) };
  if (layout.combos) {
    next.combos = layout.combos.flatMap((c) => {
      if (!c.layers?.includes(layerId)) return [c];
      const layers = c.layers.filter((l) => l !== layerId);
      return layers.length > 0 ? [{ ...c, layers }] : [];
    });
  }
  if (layout.conditionalLayers) {
    next.conditionalLayers = layout.conditionalLayers.filter(
      (c) => c.then !== layerId && !c.if.includes(layerId),
    );
  }
  if (layout.activators) {
    const activators: NonNullable<Layout['activators']> = {};
    for (const [target, list] of Object.entries(layout.activators)) {
      if (target === layerId) continue;
      const kept = list.filter((a) => a.from !== layerId && !a.via.startsWith(`key:${layerId}/`));
      if (kept.length > 0) activators[target] = kept;
    }
    next.activators = activators;
  }
  if (layout.typingPaths) {
    const paths: NonNullable<Layout['typingPaths']> = {};
    for (const [symbol, entries] of Object.entries(layout.typingPaths)) {
      paths[symbol] = entries.filter((e) => !e.producer.includes(`:${layerId}/`));
    }
    next.typingPaths = paths;
  }
  return next;
}

/** Map all targets simultaneously. An omitted tap dance binding leaves its slot empty, so later taps keep their counts. */
export function mapLayerTargets(
  b: Binding,
  layer: (id: string) => string | undefined,
  keypress?: (key: Extract<Binding, { kind: 'kp' }>) => Binding,
): Binding | null {
  const map = (part: Binding) => mapLayerTargets(part, layer, keypress);
  const r = (part: Binding): Binding => map(part) ?? { kind: 'none' };
  const steps = (list: Binding[]) => list.flatMap((part) => map(part) ?? []);
  switch (b.kind) {
    case 'kp':
      return keypress ? keypress(b) : b;
    case 'mo': {
      const target = layer(b.layer);
      if (target === undefined) return null;
      if (b.requiresLayer === undefined) return { ...b, layer: target };
      const required = layer(b.requiresLayer);
      return required === undefined ? null : { ...b, layer: target, requiresLayer: required };
    }
    case 'sl':
    case 'tog':
    case 'to':
    case 'auto_layer': {
      const target = layer(b.layer);
      return target === undefined ? null : { ...b, layer: target };
    }
    case 'lt': {
      const target = layer(b.layer);
      return target === undefined ? map(b.tap) : { ...b, layer: target, tap: r(b.tap) };
    }
    case 'hold_tap':
      return { ...b, tap: r(b.tap), hold: r(b.hold) };
    case 'mod_morph':
      return { ...b, default: r(b.default), morphed: r(b.morphed) };
    case 'layer_morph': {
      const layers = b.layers.map(layer).filter((id) => id !== undefined);
      return layers.length || !b.layers.length
        ? { ...b, layers, active: r(b.active), inactive: r(b.inactive) }
        : map(b.inactive);
    }
    case 'sentence_morph':
      return { ...b, default: r(b.default), pending: r(b.pending) };
    case 'tap_dance':
      return { ...b, bindings: b.bindings.map(r) };
    case 'macro': {
      const { then, ...macro } = b;
      const after = then && steps(then);
      if (b.steps) {
        macro.steps = steps(b.steps);
        // Empty arrays disappear on save. Never expose text shadowed by the original steps.
        if (!macro.steps.length) delete macro.symbols;
      }
      return {
        ...macro,
        ...(after && (after.length || !then?.length) && { then: after }),
      };
    }
    case 'adaptive':
      return {
        ...b,
        ...(b.default && { default: r(b.default) }),
        ...(b.triggers && { triggers: b.triggers.map((t) => ({ ...t, binding: r(t.binding) })) }),
      };
    default:
      return b;
  }
}

/**
 * The layout with one layer's id changed, and everything that names it following: its keys' and
 * combos' bindings and layers, the conditions of conditional layers, the declared ways in, the
 * layers features are on, and the typing paths that name its keys.
 */
export function changeLayerId(layout: Layout, from: string, to: string): Layout {
  const layer = (id: string) => (id === from ? to : id);
  const r = (b: Binding) => mapLayerTargets(b, layer) ?? b;
  const mapValues = <T, U>(o: Record<string, T>, f: (v: T) => U): Record<string, U> =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
  const next: Layout = {
    ...layout,
    layers: layout.layers.map((l) => ({
      ...l,
      id: layer(l.id),
      bindings: mapValues(l.bindings, r),
    })),
  };
  if (layout.combos) {
    next.combos = layout.combos.map((c) => ({
      ...c,
      binding: r(c.binding),
      ...(c.layers && { layers: c.layers.map(layer) }),
    }));
  }
  if (layout.conditionalLayers) {
    next.conditionalLayers = layout.conditionalLayers.map((c) => ({
      if: c.if.map(layer),
      then: layer(c.then),
    }));
  }
  if (layout.activators) {
    next.activators = Object.fromEntries(
      Object.entries(layout.activators).map(([target, list]) => [
        layer(target),
        list.map((a) => ({
          ...a,
          ...(a.from !== undefined && { from: layer(a.from) }),
          via: a.via.startsWith(`key:${from}/`)
            ? `key:${to}/${a.via.slice(`key:${from}/`.length)}`
            : a.via,
        })),
      ]),
    );
  }
  if (layout.typingPaths) {
    next.typingPaths = mapValues(layout.typingPaths, (entries) =>
      entries.map((e) => ({ ...e, producer: e.producer.replaceAll(`:${from}/`, `:${to}/`) })),
    );
  }
  return next;
}

/** The id the compiler knows a combo by: the one it has, or `combo` and its place. */
export const comboId = (c: ComboDef, place: number) => c.id ?? `combo${place}`;

/**
 * A free id for a combo on `keys`, named after them. A combo's producers are its id and its id
 * with a `#…` suffix (`#hold`, `#shifted`, …), so an id is taken when another combo has it, or has
 * it with a `#` after: that one's producer would share an id with one of this combo's.
 */
export function freeComboId(keys: string[], others: string[]): string {
  return unusedId(slugWords(keys.join('-')) || 'combo', {
    has: (id) => others.some((o) => o === id || o.startsWith(`${id}#`)),
  });
}

/** Whether two lists of keys name the same keys, in any order. */
export const sameKeySet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((k) => b.includes(k));
