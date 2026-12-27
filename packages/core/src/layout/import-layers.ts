import { type HostResult, translateKeycode } from '../host/locale.js';
import { slugWords, unusedId } from '../storage/ids.js';
import {
  bindingParts,
  type CompiledLayout,
  compileLayout,
  messageOf,
  referencedLayers,
} from './compile.js';
import { toCanonicalJson } from './json.js';
import { describe } from './labels.js';
import { comboId, freeComboId, layerDefault, mapLayerTargets, sameKeySet } from './ops.js';
import { safeParseLayout } from './schema.js';
import type { Binding, LayerDef, Layout, Mod } from './types.js';

// Compilation checks keys in use. Also check a default covered by explicit keys
// and combo bindings before an omitted layer could hide a dangling reference.
function checked(layout: Layout) {
  const compiled = compileLayout(layout);
  const bindings = [
    ...layout.layers.map((l) => l.bindings['*']),
    ...(layout.combos ?? []).map((c) => c.binding),
  ];
  for (const b of bindings) {
    if (!b) continue;
    for (const id of referencedLayers(b)) {
      if (!compiled.layerIndex.has(id)) throw Error(`Unknown layer ${id}`);
    }
  }
  return compiled;
}

/** Start at the base. A cycle of layer keys with no way in never adds a layer. */
function reachable(layout: Layout) {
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

interface Selection {
  from: CompiledLayout;
  to: CompiledLayout;
  copies: (LayerDef & { name: string })[];
  targets: Map<string, string>;
  losses: (string | ((result: CompiledLayout) => string))[];
}

/** Allocate all names and ids before following references, including forward ones. */
function select(from: CompiledLayout, to: CompiledLayout, layers: string[]): Selection {
  const names = new Set(to.layers.map((l) => l.name));
  const ids = new Set(to.layerIndex.keys());
  const targets = new Map<string, string>();
  const copies = from.layout.layers.flatMap((layer, i) => {
    if (!layers.includes(layer.id)) return [];
    const base = layer.name ?? layer.id;
    let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    names.add(name);
    const id = unusedId(slugWords(name) || 'layer', ids);
    ids.add(id);
    targets.set(layer.id, id);
    const bindings =
      i === 0 ? { '*': layerDefault(from.layout, i), ...layer.bindings } : { ...layer.bindings };
    return [{ ...layer, id, name, bindings }];
  });
  return { from, to, copies, targets, losses: [] };
}

const sourceName = (from: CompiledLayout, id: string) =>
  from.layers.find((l) => l.id === id)?.name ?? id;

/** On the cloned bindings, pin only settings that would change in the destination. */
function preserveDefaults(b: Binding, from: CompiledLayout, to: CompiledLayout) {
  if (b.kind === 'sk' || b.kind === 'sl') {
    const source = from.behaviorDefaults[b.kind];
    const destination = to.behaviorDefaults[b.kind];
    if (source.quickRelease !== destination.quickRelease) b.quickRelease ??= source.quickRelease;
    if (source.ignoreModifiers !== destination.ignoreModifiers)
      b.ignoreModifiers ??= source.ignoreModifiers;
    if (source.releaseAfterMs !== destination.releaseAfterMs)
      b.releaseAfterMs ??= source.releaseAfterMs;
  }
  for (const part of bindingParts(b)) preserveDefaults(part, from, to);
}

/** Express a host keycode's output directly when a different host would reinterpret it. */
function copyKeypress(
  key: Extract<Binding, { kind: 'kp' }>,
  { from, to, losses }: Selection,
  where: string,
): Binding {
  if (from.hostLocale === to.hostLocale || key.keycode === undefined) return key;
  const { keycode, ...literal } = key;
  if (from.hostLocale === 'symbols') return literal;
  const read = (...mods: Mod[]) => translateKeycode(from.hostLocale, keycode, mods);
  const plain = read();
  const shifted = read('LSHIFT');
  const context = `${where} (${keycode}, ${from.hostLocale} → ${to.hostLocale})`;
  if (!plain || !shifted) {
    losses.push(`${context} has no known translation. It will type nothing.`);
    return { kind: 'none' };
  }
  const { tag } = key;
  if (tag && (plain.deadKey || shifted.deadKey)) {
    losses.push(
      `${context} loses the tag “${tag}” on its dead key because dead keys cannot carry tags.`,
    );
  }
  const pair = (base: HostResult, shift: HostResult): Binding => {
    if (base.deadKey && shift.deadKey)
      return { kind: 'dead_key', diacritic: base.deadKey, shifted: shift.deadKey };
    if (shift.deadKey)
      return {
        kind: 'mod_morph',
        mods: ['LSHIFT', 'RSHIFT'],
        default: { kind: 'kp', symbol: base.symbol, tag },
        morphed: { kind: 'dead_key', diacritic: shift.deadKey },
      };
    return { kind: 'kp', symbol: base.symbol, shifted: shift.symbol, tag };
  };
  const normal = pair(plain, shifted);
  const alt = read('RALT');
  const altShift = read('RALT', 'LSHIFT');
  if (alt && altShift && (alt.symbol !== plain.symbol || altShift.symbol !== shifted.symbol)) {
    return { kind: 'mod_morph', mods: ['RALT'], default: normal, morphed: pair(alt, altShift) };
  }
  return normal;
}

function remap(selection: Selection, b: Binding, where: string, combo = false) {
  const { from, to, targets, losses } = selection;
  const next = mapLayerTargets(
    b,
    (id) => targets.get(id),
    (key) => copyKeypress(key, selection, where),
  );
  if (next) preserveDefaults(next, from, to);
  const missing = [...referencedLayers(b)].filter((id) => !targets.has(id));
  if (missing.length) {
    // Resolve the surviving targets against the final layout, including any numbered names.
    losses.push((result) => {
      const change = next
        ? `now “${describe(result, next)}”`
        : combo
          ? 'dropped'
          : 'now transparent';
      return `${where} (“${describe(from, b)}”) — ${change}. Layers not selected — ${missing.map((id) => sourceName(from, id)).join(', ')}.`;
    });
  }
  return next;
}

function transferKeys(selection: Selection) {
  const { copies, from, to, losses } = selection;
  for (const copy of copies) {
    const bindings: Record<string, Binding> = {};
    for (const key of from.keyIndex.keys()) {
      if (to.keyIndex.has(key)) continue;
      const b = copy.bindings[key] ?? copy.bindings['*'];
      if (b && b.kind !== 'trans' && b.kind !== 'none') {
        losses.push(
          `${copy.name} ${key} loses “${describe(from, b)}” because the key is missing from this board.`,
        );
      }
    }
    for (const [key, b] of Object.entries(copy.bindings)) {
      if (key === '*' || to.keyIndex.has(key)) {
        bindings[key] = remap(selection, b, `${copy.name} ${key === '*' ? 'default' : key}`) ?? {
          kind: 'trans',
        };
      }
    }
    if (bindings['*'] && bindings['*'].kind !== 'trans') {
      for (const key of to.keyIndex.keys())
        if (!from.keyIndex.has(key)) bindings[key] = { kind: 'trans' };
    }
    copy.bindings = bindings;
  }
}

function transferCombos(selection: Selection) {
  const { from, to, targets, copies, losses } = selection;
  const combos = [...(to.layout.combos ?? [])];
  for (const c of from.layout.combos ?? []) {
    const scope = Array.from(targets)
      .filter(([original]) => !c.layers || c.layers.includes(original))
      .map(([, id]) => id);
    if (!scope.length) continue;
    const chord = (ids: string[]) =>
      `Combo ${c.keys.join('+')} on ${copies
        .filter((l) => ids.includes(l.id))
        .map((l) => l.name)
        .join(', ')}`;
    const missing = c.keys.filter((k) => !to.keyIndex.has(k));
    if (missing.length) {
      losses.push(
        `${chord(scope)} (“${describe(from, c.binding)}”) dropped due to missing keys — ${missing.join(', ')}.`,
      );
      continue;
    }
    const same = combos.filter((existing) => sameKeySet(existing.keys, c.keys));
    const taken = scope.filter((id) =>
      same.some((combo) => !combo.layers || combo.layers.includes(id)),
    );
    if (taken.length)
      losses.push(
        `${chord(taken)} (“${describe(from, c.binding)}”) dropped because another combo already uses these keys.`,
      );
    const available = scope.filter((id) => !taken.includes(id));
    if (!available.length) continue;
    const binding = remap(selection, c.binding, chord(available), true);
    if (!binding) continue;
    combos.push({ ...c, id: freeComboId(c.keys, combos.map(comboId)), layers: available, binding });
  }
  return combos;
}

function transferConditions({ from, to, targets, copies, losses }: Selection) {
  const nameOf = (id: string) => sourceName(from, id);
  const conditionalLayers = [...(to.layout.conditionalLayers ?? [])];
  for (const c of from.layout.conditionalLayers ?? []) {
    const then = targets.get(c.then);
    if (then === undefined) continue;
    const missing = c.if.filter((id) => !targets.has(id));
    if (missing.length) {
      const name = copies.find((l) => l.id === then)?.name;
      losses.push(
        `${name} loses its condition (${c.if.map(nameOf).join(' + ')}). Layers not selected — ${missing.map(nameOf).join(', ')}.`,
      );
    } else {
      conditionalLayers.push({ if: c.if.map((id) => targets.get(id) as string), then });
    }
  }
  return conditionalLayers;
}

/** Build one proposal, including the losses the author must accept before it lands. */
export function importLayers(layout: Layout, source: Layout, layers: string[]) {
  try {
    const from = checked(structuredClone(source));
    const to = checked(layout);
    if (
      !layers.length ||
      new Set(layers).size !== layers.length ||
      layers.some((id) => !from.layerIndex.has(id))
    ) {
      return { refused: 'Choose one or more layers from the source layout.' };
    }
    const selection = select(from, to, layers);
    const { copies, losses } = selection;
    transferKeys(selection);
    const combos = transferCombos(selection);
    const conditionalLayers = transferConditions(selection);
    const next = {
      ...layout,
      layers: [...layout.layers, ...copies],
      ...(conditionalLayers.length && { conditionalLayers }),
      ...(combos.length && { combos }),
    };
    // Two readable layouts can together exceed the reader's limit after serialization.
    // Save adds an id to a draft that lacks one. Count it without assigning one to the draft.
    const saved = safeParseLayout(toCanonicalJson({ ...next, id: next.id ?? 'saved' }));
    if (!saved.ok) return { refused: saved.error };
    const reached = reachable(next);
    const unreachable = copies.filter((l) => !reached.has(l.id)).map((l) => l.name);
    return {
      layout: next,
      at: (result: CompiledLayout) => ({
        layer: copies[0].id,
        keys: [],
        imported: {
          losses: losses.map((loss) => (typeof loss === 'string' ? loss : loss(result))),
          unreachable,
        },
      }),
    };
  } catch (error) {
    return { refused: messageOf(error) };
  }
}
