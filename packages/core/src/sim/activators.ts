import type { CompiledLayout } from '../layout/compile.js';
import { modChoiceText } from '../layout/labels.js';
import { partOf } from '../layout/parts.js';
import type { ActivatorDef, Binding, ModChoice } from '../layout/types.js';
import { heldChoices, intoMorph, type MorphPath, NO_PATH } from './mod-needs.js';

/** A key the planner can press to bring a layer on. */
export interface ActivatorCandidate {
  pos: number;
  viaLayer: number;
  mode: 'tap' | 'hold';
  target: number;
  user: boolean;
  order: number;
  /** Modifiers that must be active for this part of the binding to be chosen (a mod-morph's). */
  requiredMods?: ModChoice[];
  /** Source layer restriction (user-declared activators). */
  from?: number;
  /** A combo rather than a key: its keys pressed together. `pos` is the combo's own position. */
  combo?: number;
  /** What brings the layer on: `sl`, `mo`, `lt`, `tog` or `to`. */
  kind?: string;
  /** How many times it is tapped, for a tap dance's later branch. Absent for once. */
  taps?: number;
  /** A gated `mo`: the layer index its hold needs on first, from the binding's `requiresLayer`. */
  requiresLayer?: number;
}

interface LayerTarget {
  mode: 'tap' | 'hold';
  target: number;
  kind: string;
  requiredMods?: ModChoice[];
  /** A tap dance's branch past its first: the taps that choose it. */
  taps?: number;
  /** A gated `mo`: the layer index its hold needs on first, resolved from the binding. */
  requiresLayer?: number;
}

/**
 * The most taps that can still choose something a tap less does not, however many branches the
 * dances have. Past its last branch a tap dance stays on that branch, but a tap dance inside it
 * goes on choosing by the same taps.
 */
function tapsThatChoose(b: Binding, depth = 0): number {
  if (depth > 8) return 1;
  const most = (...xs: (Binding | undefined)[]) =>
    Math.max(1, ...xs.filter((x) => x !== undefined).map((x) => tapsThatChoose(x, depth + 1)));
  switch (b.kind) {
    case 'tap_dance':
      return Math.max(b.bindings.length, most(b.bindings.at(-1)));
    case 'hold_tap':
      return most(b.tap, b.hold);
    case 'lt':
      return most(b.tap);
    case 'mod_morph':
      return most(b.default, b.morphed);
    case 'layer_morph':
      return most(b.inactive, b.active);
    case 'sentence_morph':
      return most(b.default, b.pending);
    case 'adaptive':
      return most(b.default, ...(b.triggers ?? []).map((t) => t.binding));
    default:
      return 1;
  }
}

/** The branch of a tap dance a press of `taps` taps runs, as the machine picks it. */
const branchFor = (b: Extract<Binding, { kind: 'tap_dance' }>, taps: number) =>
  b.bindings[Math.min(taps, b.bindings.length) - 1];

/**
 * The rank of a way in: by the kind of key, then one needing modifiers after one that does not,
 * then a tap dance's later branch after a first tap, then the order it was found in. Each band is
 * wider than the ones after it can reach.
 */
const orderOf = (t: LayerTarget, order: number) =>
  (KIND_ORDER[t.kind] ?? 5) * 1e9 +
  (t.requiredMods?.length ? 5e8 : 0) +
  // Held under the modifiers' band however many taps a tap dance has.
  Math.min((t.taps ?? 1) - 1, 499) * 1e6 +
  order;

function collectLayerTargets(
  compiled: CompiledLayout,
  b: Binding,
  mode: 'tap' | 'hold',
  out: LayerTarget[],
  depth = 0,
  path: MorphPath = NO_PATH,
  /** Inside a tap-hold's hold, where a tap's behaviour runs when the key is held. */
  holdArm = false,
  /**
   * The taps of the press, once a tap dance has chosen a branch by them; undefined outside one. A
   * tap dance inside a branch chooses by the same taps, as the machine does.
   */
  taps?: number,
): void {
  if (depth > 8) return;
  const li = (id: string) => compiled.layerIndex.get(id);
  const push = (target: number | undefined, kind: string, requiresLayer?: number) => {
    if (target === undefined) return;
    // A part no modifiers held can choose is no way in.
    const requiredMods = heldChoices(path);
    if (requiredMods === null) return;
    out.push({
      mode,
      target,
      kind,
      ...(requiredMods.length ? { requiredMods } : {}),
      ...(taps !== undefined && taps > 1 ? { taps } : {}),
      ...(requiresLayer !== undefined ? { requiresLayer } : {}),
    });
  };
  const next = (x: Binding, p = path, arm = holdArm, t = taps) =>
    collectLayerTargets(compiled, x, mode, out, depth + 1, p, arm, t);
  switch (b.kind) {
    case 'sl':
    case 'tog':
    case 'to':
      // On a tap-hold's hold too: the key is held past its tapping term, and comes up again.
      if (mode === 'tap' || holdArm) push(li(b.layer), b.kind);
      return;
    case 'mo':
      // compileLayout refuses a gate it does not know, so one resolves to a layer index.
      if (mode === 'hold')
        push(li(b.layer), 'mo', b.requiresLayer === undefined ? undefined : li(b.requiresLayer));
      return;
    case 'lt':
      if (mode === 'hold') push(li(b.layer), 'lt');
      else next(b.tap);
      return;
    case 'hold_tap':
      next(mode === 'hold' ? b.hold : b.tap, path, mode === 'hold');
      return;
    case 'mod_morph':
      next(b.default, intoMorph(path, b, false));
      next(b.morphed, intoMorph(path, b, true));
      return;
    case 'layer_morph':
      next(b.inactive);
      next(b.active);
      return;
    // The part it has but while a sentence's capital is pending, which no press of the planner's
    // can count on.
    case 'sentence_morph':
      next(b.default);
      return;
    case 'tap_dance':
      // Inside a branch, the branch the press's taps choose, as the machine picks it. Tapped, each
      // branch is a way in, chosen by its number of taps; held, a key is pressed once.
      if (taps !== undefined) {
        const x = branchFor(b, taps);
        if (x) next(x, path, holdArm, taps);
      } else if (mode === 'tap' && !holdArm) {
        for (let t = 1; t <= tapsThatChoose(b); t++) {
          const x = branchFor(b, t);
          if (x) next(x, path, holdArm, t);
        }
      } else if (b.bindings[0]) next(b.bindings[0], path, holdArm, 1);
      return;
    case 'adaptive':
      if (b.default) next(b.default);
      return;
    default:
      return;
  }
}

const KIND_ORDER: Record<string, number> = { sl: 0, mo: 1, lt: 1, tog: 2, to: 3 };

/**
 * Every key the planner may press to bring each layer on, best first: the ones a layout declares
 * in `activators`, then what its keys do when tapped or held — one-shot, hold, toggle, switch — and
 * what its typing combos do when their keys are tapped together, from each layer they fire on.
 * Keyed by target layer index.
 */
export function discoverActivators(
  c: CompiledLayout,
  user: Record<string, ActivatorDef[]>,
): Map<number, ActivatorCandidate[]> {
  const activators = new Map<number, ActivatorCandidate[]>();
  let order = 0;
  for (const layer of c.layers) {
    for (let pos = 0; pos < c.keys.length; pos++) {
      const b = layer.bindings[pos];
      if (b.kind === 'trans' || b.kind === 'none') continue;
      for (const mode of ['tap', 'hold'] as const) {
        const targets: LayerTarget[] = [];
        collectLayerTargets(c, b, mode, targets);
        for (const t of targets) {
          const list = activators.get(t.target) ?? [];
          list.push({
            pos,
            viaLayer: layer.idx,
            mode,
            target: t.target,
            user: false,
            order: orderOf(t, order++),
            requiredMods: t.requiredMods,
            kind: t.kind,
            ...(t.taps ? { taps: t.taps } : {}),
            ...(t.requiresLayer !== undefined ? { requiresLayer: t.requiresLayer } : {}),
          });
          activators.set(t.target, list);
        }
      }
    }
  }
  for (const combo of c.combos) {
    if (combo.role !== 'typing') continue;
    for (const mode of ['tap', 'hold'] as const) {
      const targets: LayerTarget[] = [];
      collectLayerTargets(c, combo.binding, mode, targets);
      for (const t of targets) {
        // A held chord is let go in the same action: a layer it holds is off again at once, and
        // only one it turns on and leaves on (a one-shot, a toggle, a switch) is a way in.
        if (mode === 'hold' && (t.kind === 'mo' || t.kind === 'lt')) continue;
        for (const layer of c.layers) {
          const fires = combo.layerMask === null || (combo.layerMask & (1 << layer.idx)) !== 0;
          if (!fires || layer.idx === t.target) continue;
          const list = activators.get(t.target) ?? [];
          list.push({
            pos: combo.pos,
            viaLayer: layer.idx,
            mode,
            target: t.target,
            user: false,
            order: orderOf(t, order++),
            requiredMods: t.requiredMods,
            combo: combo.idx,
            kind: t.kind,
            ...(t.taps ? { taps: t.taps } : {}),
            ...(t.requiresLayer !== undefined ? { requiresLayer: t.requiresLayer } : {}),
          });
          activators.set(t.target, list);
        }
      }
    }
  }
  for (const [targetId, defs] of Object.entries(user)) {
    const target = c.layerIndex.get(targetId);
    if (target === undefined) continue;
    defs.forEach((d, i) => {
      const m = /^key:([^/]+)\/(.+)$/.exec(d.via);
      if (!m) return;
      const viaLayer = c.layerIndex.get(m[1]);
      const pos = c.keyIndex.get(m[2]);
      if (viaLayer === undefined || pos === undefined) return;
      const list = activators.get(target) ?? [];
      // The key's own best way in that fits what the declaration says of the modifiers: how it is
      // pressed and, for a tap dance's later branch, how often, both from that one route.
      const declaredMods = d.requires?.mods;
      const fits = (a: ActivatorCandidate) =>
        declaredMods?.length
          ? (a.requiredMods ?? []).length > 0 &&
            (a.requiredMods ?? []).every((choice) => choice.some((m) => declaredMods.includes(m)))
          : !a.requiredMods?.length;
      const own = list
        .filter((a) => a.pos === pos && a.viaLayer === viaLayer)
        .sort((a, b) => a.order - b.order);
      const existing = own.find(fits) ?? own[0];
      const mode = existing?.mode ?? 'tap';
      const cand: ActivatorCandidate = {
        pos,
        viaLayer,
        mode,
        target,
        user: true,
        order: -1000 + i,
        requiredMods: d.requires?.mods?.map((m) => [m]) ?? existing?.requiredMods,
        ...(existing?.kind ? { kind: existing.kind } : {}),
        ...(existing?.taps ? { taps: existing.taps } : {}),
        ...(existing?.requiresLayer !== undefined ? { requiresLayer: existing.requiresLayer } : {}),
      };
      if (d.from && d.from !== '*') cand.from = c.layerIndex.get(d.from);
      list.unshift(cand);
      activators.set(target, list);
    });
  }
  for (const list of activators.values()) list.sort((a, b) => a.order - b.order);
  return activators;
}

/**
 * Every press that may turn off a layer left on, best first: the keys and the typing combos that
 * toggle a layer or switch to one, on the layer itself too, and the keys a layout declares as ways
 * in, which may toggle by a macro. Whether one does turn a layer off is seen when it is pressed: a
 * toggle turns its layer on as well, and a switch turns off every layer but its own.
 */
export function discoverWaysOut(
  c: CompiledLayout,
  activators: Map<number, ActivatorCandidate[]>,
): ActivatorCandidate[] {
  const out = [...activators.values()].flatMap((list) => list.filter((a) => a.user));
  let order = 0;
  const add = (b: Binding, at: { pos: number; viaLayer: number; combo?: number }) => {
    for (const mode of ['tap', 'hold'] as const) {
      const targets: LayerTarget[] = [];
      collectLayerTargets(c, b, mode, targets);
      for (const t of targets)
        if (t.kind === 'tog' || t.kind === 'to')
          out.push({ ...t, ...at, user: false, order: orderOf(t, order++) });
    }
  };
  for (const layer of c.layers)
    layer.bindings.forEach((b, pos) => {
      if (b.kind !== 'trans' && b.kind !== 'none') add(b, { pos, viaLayer: layer.idx });
    });
  for (const combo of c.combos) {
    if (combo.role !== 'typing') continue;
    // One that fires on every layer needs none brought on: the base layer is always on.
    for (const layer of combo.layerMask === null ? c.layers.slice(0, 1) : c.layers)
      if (combo.layerMask === null || (combo.layerMask & (1 << layer.idx)) !== 0)
        add(combo.binding, { pos: combo.pos, viaLayer: layer.idx, combo: combo.idx });
  }
  return out.sort((a, b) => a.order - b.order);
}

/**
 * The keys that could each make the same tap. For each tap that brings a layer on, the other keys
 * that bring the same layer on from the same layer by a tap, needing no modifier, in the order they
 * are tried after it. A declared way in is among them, so it is not a key no other can stand in
 * for. Whether a key really does stand in is settled when it is pressed: the same kind of tap, and
 * the board left exactly as the first key leaves it.
 */
export function standInPeers(
  activators: Map<number, ActivatorCandidate[]>,
): Map<ActivatorCandidate, ActivatorCandidate[]> {
  const out = new Map<ActivatorCandidate, ActivatorCandidate[]>();
  for (const list of activators.values()) {
    const byLayer = new Map<number, ActivatorCandidate[]>();
    for (const cand of list) {
      // A combo is not a key another key could stand in for, nor is a tap dance's later branch.
      if (cand.mode !== 'tap' || cand.requiredMods?.length || cand.combo !== undefined || cand.taps)
        continue;
      const group = byLayer.get(cand.viaLayer) ?? [];
      group.push(cand);
      byLayer.set(cand.viaLayer, group);
    }
    for (const group of byLayer.values()) {
      group.forEach((cand, i) => {
        const peers: ActivatorCandidate[] = [];
        for (const other of group.slice(i + 1)) {
          if (other.pos !== cand.pos && !peers.some((p) => p.pos === other.pos)) peers.push(other);
        }
        if (peers.length) out.set(cand, peers);
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the keys that reach a layer

/** How a press on a key reaches the layer: what kind of thing on the key does it. */
export type ReachOrigin = 'key' | 'activator' | 'macro' | 'adaptive';

/** One way a key brings the layer on. */
export interface ReachRoute {
  mode: 'hold' | 'tap';
  origin: ReachOrigin;
  /** The layer the key is pressed on. */
  via: number;
  /** The layout declares this press as the way in (`activators`). */
  declared?: boolean;
  /** A declared way in that applies only from this layer. */
  from?: number;
  /** Modifiers held for the part of the key that does it, a choice each. */
  mods?: ModChoice[];
  /** An adaptive key's branch: only after these. */
  after?: { afterAny?: string[]; afterTags?: string[] };
  /** A sentence morph's part for while a sentence's capital is pending: only then. */
  afterSentence?: true;
  /** The tap of a tap dance that does it, from the second on. */
  taps?: number;
  /** For a layer that comes on with others: the one this press brings on, and the rest it needs. */
  through?: { layer: number; with: number[] };
  /**
   * A gated `mo`: the hold turns the layer on only while this layer is already on. The gate is a
   * layer the planner must bring on first, held on a key of its own, like a conditional layer's.
   */
  gate?: number;
  /** A combo's key: the other keys pressed together with it. */
  chord?: number[];
}

/** A key held or tapped to bring a layer on, and every way it does. */
export interface ReachKey {
  pos: number;
  how: 'held' | 'tapped' | 'both';
  routes: ReachRoute[];
}

interface Extra {
  /** Inside something the planner does not press to change layers: a macro, a branch, a tap dance. */
  extra: boolean;
  origin: ReachOrigin;
  /** What the key's mod morphs need of the modifiers on the way to this part. */
  path?: MorphPath;
  after?: ReachRoute['after'];
  afterSentence?: true;
  taps?: number;
  /** Inside a tap dance's branch, where a tap dance inside chooses by the same taps. */
  inDance?: boolean;
  /** Inside a tap-hold's hold, where a tap's behaviour runs when the key is held. */
  holdArm?: boolean;
}

/**
 * The routes the machine runs but the planner has no need to press for: a macro that arms the
 * layer, an adaptive key's branch, a later tap of a tap dance, an auto layer, a sentence morph's
 * part for after a sentence's end. Only those are emitted, so together with the planner's own
 * activators nothing is counted twice.
 */
function extraRoutes(
  c: CompiledLayout,
  b: Binding,
  mode: 'tap' | 'hold',
  target: number,
  via: number,
  ctx: Extra,
  out: ReachRoute[],
  depth = 0,
): void {
  if (depth > 8) return;
  const reaches = (layer: string) => c.layerIndex.get(layer) === target;
  const reach = (m: 'tap' | 'hold', gate?: number) => {
    // A part no modifiers held can choose is no way in.
    const mods = heldChoices(ctx.path ?? NO_PATH);
    if (mods === null) return;
    out.push({
      mode: m,
      origin: ctx.origin,
      via,
      ...(mods.length ? { mods } : {}),
      ...(ctx.after ? { after: ctx.after } : {}),
      ...(ctx.afterSentence ? { afterSentence: true } : {}),
      ...(ctx.taps ? { taps: ctx.taps } : {}),
      ...(gate !== undefined ? { gate } : {}),
    });
  };
  const next = (x: Binding, m: 'tap' | 'hold', more: Partial<Extra> = {}) =>
    extraRoutes(c, x, m, target, via, { ...ctx, ...more }, out, depth + 1);
  switch (b.kind) {
    case 'sl':
    case 'tog':
    case 'to':
      if (ctx.extra && (mode === 'tap' || ctx.holdArm) && reaches(b.layer)) reach(mode);
      return;
    case 'auto_layer':
      if ((mode === 'tap' || ctx.holdArm) && reaches(b.layer)) reach(mode);
      return;
    case 'mo':
      if (ctx.extra && mode === 'hold' && reaches(b.layer))
        reach(
          'hold',
          b.requiresLayer === undefined ? undefined : c.layerIndex.get(b.requiresLayer),
        );
      return;
    case 'lt':
      if (mode === 'hold') {
        if (ctx.extra && reaches(b.layer)) reach('hold');
      } else next(b.tap, mode);
      return;
    case 'hold_tap':
      next(mode === 'hold' ? b.hold : b.tap, mode, { holdArm: mode === 'hold' });
      return;
    case 'mod_morph':
      next(b.default, mode, { path: intoMorph(ctx.path ?? NO_PATH, b, false) });
      next(b.morphed, mode, { path: intoMorph(ctx.path ?? NO_PATH, b, true) });
      return;
    case 'layer_morph':
      next(b.inactive, mode);
      next(b.active, mode);
      return;
    case 'sentence_morph':
      next(b.default, mode);
      // A route the planner does not press, as `collectLayerTargets` leaves it out.
      next(b.pending, mode, { extra: true, afterSentence: true });
      return;
    case 'tap_dance':
      // Tapped, the planner presses a later branch itself, as `collectLayerTargets` finds it; held,
      // or inside another tap dance, a later branch is a route it does not press.
      if (ctx.inDance) {
        const x = branchFor(b, ctx.taps ?? 1);
        if (x) next(x, mode);
        return;
      }
      {
        const planned = mode === 'tap' && !ctx.holdArm;
        // Held, on its own or in a tap-hold's hold, a tap dance is pressed once: its first branch.
        const last = mode === 'hold' ? 1 : tapsThatChoose(b);
        for (let t = 1; t <= last; t++) {
          const x = branchFor(b, t);
          if (!x) continue;
          next(x, mode, {
            inDance: true,
            ...(t === 1 ? {} : planned ? { taps: t } : { extra: true, taps: t }),
          });
        }
      }
      return;
    case 'adaptive':
      if (b.default) next(b.default, mode);
      if (mode !== 'tap' && !ctx.holdArm) return;
      for (const t of b.triggers ?? []) {
        const after = {
          ...(t.afterAny?.length ? { afterAny: t.afterAny } : {}),
          ...(t.afterTags?.length ? { afterTags: t.afterTags } : {}),
        };
        next(t.binding, mode, { extra: true, origin: 'adaptive', after });
      }
      return;
    case 'macro':
      // Held or tapped, the press runs the macro's steps; the key is marked the way it is pressed.
      if (mode !== 'tap' && !ctx.holdArm) return;
      for (const s of [...(b.steps ?? []), ...(b.then ?? [])]) {
        next(s, mode, { extra: true, origin: ctx.origin === 'key' ? 'macro' : ctx.origin });
      }
      return;
    default:
      return;
  }
}

const sameRoute = (a: ReachRoute, b: ReachRoute) => JSON.stringify(a) === JSON.stringify(b);
const routeKey = (pos: number, route: ReachRoute) => {
  const { through: _through, ...direct } = route;
  return JSON.stringify([pos, direct]);
};

/** Whether any part of a binding brings the layer on: a layer key, a macro step, a branch, a tap. */
export function bindingReaches(c: CompiledLayout, b: Binding, layer: number, via: number): boolean {
  const out: ReachRoute[] = [];
  for (const mode of ['tap', 'hold'] as const) {
    extraRoutes(c, b, mode, layer, via, { extra: true, origin: 'key' }, out);
  }
  return out.length > 0;
}

/** The routes straight into a layer, not through another that turns it on. */
function directRoutes(
  c: CompiledLayout,
  layer: number,
  declared: Record<string, ActivatorDef[]>,
): Map<number, ReachRoute[]> {
  const byPos = new Map<number, ReachRoute[]>();
  const add = (pos: number, r: ReachRoute) => {
    const list = byPos.get(pos) ?? [];
    if (!list.some((x) => sameRoute(x, r))) list.push(r);
    byPos.set(pos, list);
  };
  const candidates = (discoverActivators(c, declared).get(layer) ?? []).filter(
    // A key on the layer itself is how to leave it, or stay in it, not how to get there.
    (a) => a.viaLayer !== layer,
  );
  for (const a of candidates.filter((x) => !x.user)) {
    const route: ReachRoute = {
      mode: a.mode,
      origin: 'key',
      via: a.viaLayer,
      ...(a.requiredMods?.length ? { mods: a.requiredMods } : {}),
      ...(a.taps ? { taps: a.taps } : {}),
      ...(a.requiresLayer !== undefined ? { gate: a.requiresLayer } : {}),
    };
    if (a.combo === undefined) {
      add(a.pos, route);
      continue;
    }
    // Every key of a combo is marked, each naming the others it is pressed with.
    const keys = c.combos[a.combo].keys;
    for (const pos of keys) add(pos, { ...route, chord: keys.filter((k) => k !== pos) });
  }
  for (const a of candidates.filter((x) => x.user)) {
    // The route the declaration is: the same press, taps and modifiers, else the same press.
    const routes = byPos.get(a.pos)?.filter((r) => r.via === a.viaLayer && r.mode === a.mode) ?? [];
    const own =
      routes.find(
        (r) =>
          r.taps === a.taps &&
          JSON.stringify(r.mods ?? []) === JSON.stringify(a.requiredMods ?? []),
      ) ?? routes[0];
    if (own) {
      own.declared = true;
      if (a.from !== undefined) own.from = a.from;
      continue;
    }
    // The simulator passes over a declared key that no longer brings the layer on; so does the board.
    const b = c.layers[a.viaLayer]?.bindings[a.pos];
    if (!b || !bindingReaches(c, b, layer, a.viaLayer)) continue;
    add(a.pos, {
      mode: a.mode,
      origin: 'activator',
      via: a.viaLayer,
      declared: true,
      ...(a.from !== undefined ? { from: a.from } : {}),
      ...(a.requiredMods?.length ? { mods: a.requiredMods } : {}),
      ...(a.taps ? { taps: a.taps } : {}),
      ...(a.requiresLayer !== undefined ? { gate: a.requiresLayer } : {}),
    });
  }
  c.layers.forEach((l, via) => {
    l.bindings.forEach((b, pos) => {
      if (b.kind === 'trans' || b.kind === 'none') return;
      for (const mode of ['tap', 'hold'] as const) {
        const out: ReachRoute[] = [];
        extraRoutes(c, b, mode, layer, via, { extra: false, origin: 'key' }, out);
        for (const r of out) {
          // On the layer itself, a key is how to leave it or stay in it, but one that types and
          // then turns it on again, as a macro ending in a one-shot to it does, brings it back
          // for the next key after its own press used it up.
          if (via === layer && r.origin !== 'macro') continue;
          add(pos, r);
        }
      }
    });
  });
  return byPos;
}

/**
 * The keys held or tapped to bring a layer on, as the board marks them on that layer: the keys the
 * simulator presses to get there, the ones a layout declares, and what the machine also runs — a
 * macro that arms the layer (the only way into Magic Romak's Ç extension), a magic key's branch,
 * an auto layer, a later tap of a tap dance. A layer that comes on when others are on together is
 * reached through those, and through nothing else: the machine turns it off any other way.
 *
 * The base layer is never reached; it is always on.
 */
export function reachKeys(
  c: CompiledLayout,
  layer: number,
  declared: Record<string, ActivatorDef[]> = c.layout.activators ?? {},
  seen: ReadonlySet<number> = new Set(),
): ReachKey[] {
  if (layer <= 0 || layer >= c.layers.length || seen.has(layer)) return [];
  const conditions = c.conditionalLayers.filter((x) => x.then === layer);
  let byPos: Map<number, ReachRoute[]>;
  if (conditions.length > 0) {
    byPos = new Map();
    const inner = new Set([...seen, layer]);
    for (const cond of conditions) {
      const ifs = c.layers.map((l) => l.idx).filter((i) => (cond.ifMask & (1 << i)) !== 0);
      for (const through of ifs) {
        for (const k of reachKeys(c, through, declared, inner)) {
          const list = byPos.get(k.pos) ?? [];
          for (const r of k.routes) {
            if (r.via === layer) continue;
            const routed: ReachRoute = {
              ...r,
              through: { layer: through, with: ifs.filter((i) => i !== through) },
            };
            if (!list.some((x) => sameRoute(x, routed))) list.push(routed);
          }
          if (list.length > 0) byPos.set(k.pos, list);
        }
      }
    }
  } else {
    byPos = directRoutes(c, layer, declared);
    const gated = [...byPos.entries()].flatMap(([pos, routes]) =>
      routes.filter((route) => route.gate !== undefined).map((route) => ({ pos, route })),
    );
    for (const { pos, route } of gated) {
      const gate = route.gate!;
      // The base layer is always on, so it needs no activator of its own.
      if (gate === 0) continue;
      const viable = layerPaths(c, layer, declared, { pos, route });
      const prerequisites = reachKeys(c, gate, declared, new Set([...seen, layer]));
      if (!viable.length || !prerequisites.length) {
        byPos.set(
          pos,
          (byPos.get(pos) ?? []).filter((r) => r !== route),
        );
        continue;
      }
      route.through = { layer, with: [gate] };
      for (const key of prerequisites) {
        const list = byPos.get(key.pos) ?? [];
        for (const r of key.routes) {
          if (!viable.some((path) => path.trace?.has(routeKey(key.pos, r)))) continue;
          const routed: ReachRoute = { ...r, through: { layer: gate, with: [layer] } };
          if (!list.some((existing) => sameRoute(existing, routed))) list.push(routed);
        }
        byPos.set(key.pos, list);
      }
    }
  }
  return [...byPos.entries()]
    .filter(([, routes]) => routes.length > 0)
    .sort(([a], [b]) => a - b)
    .map(([pos, routes]) => {
      const held = routes.some((r) => r.mode === 'hold');
      const tapped = routes.some((r) => r.mode === 'tap');
      return { pos, how: held && tapped ? 'both' : held ? 'held' : 'tapped', routes };
    });
}

/**
 * How a held key brings `target` on: `held` while it stays down, as `mo` and `lt` do, `let go` when
 * it arms, toggles or switches to it and comes up again, or `none`. A morph whose parts differ is
 * `let go` if any part is, the thumb being free for that part.
 */
function holdOf(
  c: CompiledLayout,
  b: Binding,
  target: number,
  depth = 0,
): 'held' | 'let go' | 'none' {
  if (depth > 8) return 'none';
  const reaches = (layer: string) => c.layerIndex.get(layer) === target;
  const either = (...parts: Binding[]) => {
    const hows = parts.map((x) => holdOf(c, x, target, depth + 1));
    return hows.includes('let go') ? 'let go' : hows.includes('held') ? 'held' : 'none';
  };
  switch (b.kind) {
    case 'mo':
    case 'lt':
      return reaches(b.layer) ? 'held' : 'none';
    case 'sl':
    case 'tog':
    case 'to':
    case 'auto_layer':
      return reaches(b.layer) ? 'let go' : 'none';
    case 'hold_tap':
      return holdOf(c, b.hold, target, depth + 1);
    case 'mod_morph':
      return either(b.default, b.morphed);
    case 'layer_morph':
      return either(b.inactive, b.active);
    case 'sentence_morph':
      return either(b.default, b.pending);
    case 'tap_dance': {
      // Held, a tap dance is pressed once: its first branch.
      const first = branchFor(b, 1);
      return first ? holdOf(c, first, target, depth + 1) : 'none';
    }
    case 'adaptive':
      return b.default ? holdOf(c, b.default, target, depth + 1) : 'none';
    case 'macro':
      return 'let go';
    default:
      return 'none';
  }
}

/**
 * The thumb keys out of reach while a layer is on: every thumb key of a hand whose thumb is holding
 * a key down to keep the layer on, the held key among them. A hand is holding when every way onto
 * the layer holds one of its thumb keys down, as `mo` and `lt` do; a key that arms, toggles or
 * switches to the layer is let go. A layer that comes on with others together holds each of
 * theirs, so with Numbers held by one thumb and Symbols by the other, Extras has no thumb free;
 * where several sets of layers bring it on, a hand is holding only if it is in each set.
 */
export function blockedThumbs(c: CompiledLayout, layer: number): number[] {
  if (layer <= 0 || layer >= c.layers.length) return [];
  const paths = layerPaths(c, layer, c.layout.activators ?? {});
  const holding = new Set(
    ['L', 'R'].filter(
      (hand) =>
        paths.length > 0 &&
        paths.every((p) =>
          [...p.held.keys()].some((pos) => c.keys[pos]?.thumb && c.keys[pos].hand === hand),
        ),
    ),
  );
  return c.keys.flatMap((k, pos) => (k.thumb && holding.has(k.hand) ? [pos] : []));
}

type Held = { layer: number; gate?: number };
type LayerPath = {
  persistent: Set<number>;
  shots: Set<number>;
  held: Map<number, Held>;
  trace?: Set<string>;
};

/** Complete paths to a layer, optionally requiring one particular final route. */
function layerPaths(
  c: CompiledLayout,
  layer: number,
  declared: Record<string, ActivatorDef[]>,
  final?: { pos: number; route: ReachRoute },
): LayerPath[] {
  // Display routes flatten prerequisites into `through`. Blocking instead needs whole paths:
  // each prerequisite must be reachable together, without pressing a key already held.
  type Path = LayerPath;
  const candidates = discoverActivators(c, declared);
  const routes = new Map<number, Map<number, ReachRoute[]>>();
  const direct = (target: number) => {
    let found = routes.get(target);
    if (!found) {
      found = directRoutes(c, target, declared);
      routes.set(target, found);
    }
    return found;
  };
  const unique = (paths: Path[]) => {
    const seen = new Map<string, Path>();
    return paths.filter((p) => {
      const key = JSON.stringify([
        [...p.persistent].sort((a, b) => a - b),
        [...p.shots].sort((a, b) => a - b),
        [...p.held].sort(([a], [b]) => a - b),
      ]);
      const existing = seen.get(key);
      if (existing) {
        for (const route of p.trace ?? []) existing.trace?.add(route);
        return false;
      }
      seen.set(key, p);
      return true;
    });
  };
  const active = (p: Path) => {
    const layers = new Set([0, ...p.persistent, ...p.shots]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const hold of p.held.values()) {
        if ((hold.gate === undefined || layers.has(hold.gate)) && !layers.has(hold.layer)) {
          layers.add(hold.layer);
          changed = true;
        }
      }
      for (const cond of c.conditionalLayers) {
        const needs = c.layers.filter((l) => (cond.ifMask & (1 << l.idx)) !== 0);
        if (!layers.has(cond.then) && needs.every((l) => layers.has(l.idx))) {
          layers.add(cond.then);
          changed = true;
        }
      }
    }
    return layers;
  };
  const reach = (target: number, path: Path, visiting: ReadonlySet<number>): Path[] => {
    if (target === 0 || active(path).has(target)) return [path];
    if (visiting.has(target)) return [];
    const next = new Set([...visiting, target]);
    const conditions = c.conditionalLayers.filter((x) => x.then === target);
    const requirements = new Map<string, Path[]>();
    const requireAll = (needs: number[], initial: Path): Path[] => {
      if (!needs.length) return [initial];
      const key = JSON.stringify([
        needs,
        [...initial.persistent].sort((a, b) => a - b),
        [...initial.shots].sort((a, b) => a - b),
        [...initial.held].sort(([a], [b]) => a - b),
      ]);
      const cached = requirements.get(key);
      if (cached) return cached;
      // Either prerequisite can be brought on first; one may depend on the other.
      const result = unique(
        needs.flatMap((need, i) =>
          reach(need, initial, next).flatMap((p) =>
            requireAll(
              needs.filter((_, j) => i !== j),
              p,
            ),
          ),
        ),
      );
      requirements.set(key, result);
      return result;
    };
    if (conditions.length) {
      return unique(
        conditions.flatMap((cond) => {
          const needs = c.layers.map((l) => l.idx).filter((i) => (cond.ifMask & (1 << i)) !== 0);
          return requireAll(needs, path).filter((p) => active(p).has(target));
        }),
      );
    }
    const results: Path[] = [];
    for (const [pos, options] of direct(target)) {
      for (const route of options) {
        if (final && target === layer && (pos !== final.pos || !sameRoute(route, final.route)))
          continue;
        // A gated hold can be pressed before its gate, then become active when the gate comes on.
        // This matters when the gate would hide the key, or is a one-shot consumed by a later press.
        if (
          final &&
          route.gate !== undefined &&
          route.mode === 'hold' &&
          !route.chord?.length &&
          holdOf(c, c.layers[route.via].bindings[pos], target) === 'held'
        ) {
          const source = [
            ...new Set([route.via, ...(route.from === undefined ? [] : [route.from])]),
          ].filter((i) => i !== 0);
          for (const p of requireAll(source, path)) {
            if (p.held.has(pos) || !source.every((i) => active(p).has(i))) continue;
            const held = new Map(p.held);
            held.set(pos, { layer: target, gate: route.gate });
            const trace = p.trace && new Set([...p.trace, routeKey(pos, route)]);
            const pending = {
              persistent: new Set(p.persistent),
              shots: new Set<number>(),
              held,
              ...(trace ? { trace } : {}),
            };
            results.push(...reach(route.gate, pending, next).filter((q) => active(q).has(target)));
          }
        }
        const needs = [
          ...new Set([
            route.via,
            ...(route.from === undefined ? [] : [route.from]),
            ...(route.gate === undefined ? [] : [route.gate]),
          ]),
        ].filter((i) => i !== 0);
        for (const p of requireAll(needs, path)) {
          const keys = [pos, ...(route.chord ?? [])];
          if (keys.some((key) => p.held.has(key)) || !needs.every((i) => active(p).has(i)))
            continue;
          const held = new Map(p.held);
          const persistent = new Set(p.persistent);
          const shots = new Set<number>();
          const candidate = (candidates.get(target) ?? []).find(
            (a) =>
              (a.combo === undefined ? a.pos === pos : c.combos[a.combo].keys.includes(pos)) &&
              a.viaLayer === route.via &&
              a.mode === route.mode &&
              a.taps === route.taps &&
              a.requiresLayer === route.gate &&
              JSON.stringify(a.requiredMods ?? []) === JSON.stringify(route.mods ?? []),
          );
          const kind = candidate?.kind;
          if (
            route.mode === 'hold' &&
            !route.chord?.length &&
            holdOf(c, c.layers[route.via].bindings[pos], target) === 'held'
          ) {
            held.set(pos, {
              layer: target,
              ...(route.gate === undefined ? {} : { gate: route.gate }),
            });
          } else if (kind === 'to') {
            held.clear();
            persistent.clear();
            persistent.add(target);
          } else if (kind === 'sl') {
            shots.add(target);
          } else {
            persistent.add(target);
          }
          const trace = p.trace && new Set([...p.trace, routeKey(pos, route)]);
          const result = { persistent, shots, held, ...(trace ? { trace } : {}) };
          // A source hold may be released after a toggle or one-shot fires. Keep every subset that
          // still reaches the target, including holds needed by nested gates and conditions.
          const releases = [...held.keys()].reduce<Path[]>(
            (paths, key) =>
              paths.flatMap((p) => {
                const remaining = new Map(p.held);
                remaining.delete(key);
                return [p, { ...p, held: remaining }];
              }),
            [result],
          );
          results.push(...releases.filter((p) => active(p).has(target)));
        }
      }
    }
    return unique(results);
  };
  return reach(
    layer,
    {
      persistent: new Set(),
      shots: new Set(),
      held: new Map(),
      ...(final ? { trace: new Set<string>() } : {}),
    },
    new Set(),
  );
}

/** The text a key's macro types, found on its Plain part: what a reader knows it by. */
function macroText(b: Binding | undefined): string {
  const p = b && partOf(b);
  if (p?.kind !== 'macro') return '';
  return (
    p.symbols ??
    (p.steps ?? [])
      .map((s) => (s.kind === 'kp' ? (s.symbol ?? '') : s.kind === 'macro' ? macroText(s) : ''))
      .join('')
  );
}

/** `a`, `a or b`, `a, b or c`. */
function orList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

/** `a`, `a and b`, `a, b and c`. */
function andList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const TIMES = ['', '', 'twice', 'three times', 'four times'];

/**
 * A reach key in words, for its spoken name and the legend under the board: "held from Alpha 1 or
 * Numbers to reach Symbols", "tapped from Ç extension, or from Alpha 1 after v, x or j, to reach
 * Alpha 2".
 */
export function describeReach(c: CompiledLayout, layer: number, key: ReachKey): string {
  const name = (i: number) => c.layers[i]?.name ?? String(i);
  const verbs = new Map<string, { plain: string[]; qualified: string[] }>();
  const through = new Set<string>();
  for (const r of key.routes) {
    const verb =
      r.mode === 'hold'
        ? 'held'
        : r.taps && r.taps > 1
          ? `tapped ${TIMES[r.taps] ?? `${r.taps} times`}`
          : 'tapped';
    const qualifiers: string[] = [];
    if (r.afterSentence) qualifiers.push('after a sentence ends');
    if (r.after?.afterAny?.length) qualifiers.push(`after ${orList(r.after.afterAny)}`);
    if (r.after?.afterTags?.length)
      qualifiers.push(`after a key tagged ${orList(r.after.afterTags)}`);
    if (r.chord?.length)
      qualifiers.push(`together with ${andList(r.chord.map((p) => c.keys[p].id))}`);
    if (r.mods?.length) qualifiers.push(`with ${andList(r.mods.map(modChoiceText))}`);
    if (r.origin === 'macro') {
      const text = macroText(c.layers[r.via].bindings[key.pos]);
      qualifiers.push(text ? `by the ${text} macro` : 'by its macro');
    }
    const entry = verbs.get(verb) ?? { plain: [], qualified: [] };
    const where = name(r.via);
    if (qualifiers.length === 0) {
      if (!entry.plain.includes(where)) entry.plain.push(where);
    } else {
      const phrase = `${r.via === layer ? 'on' : 'from'} ${where} ${qualifiers.join(', ')}`;
      if (!entry.qualified.includes(phrase)) entry.qualified.push(phrase);
    }
    verbs.set(verb, entry);
    if (r.through) {
      const others = r.through.with.map(name);
      through.add(
        `${name(r.through.layer)}, which turns ${name(layer)} on together with ${orList(others).replace(/ or ([^,]+)$/, ' and $1')}`,
      );
    }
  }
  const parts = [...verbs.entries()].map(([verb, { plain, qualified }]) => {
    const phrases = [...(plain.length ? [`from ${orList(plain)}`] : []), ...qualified];
    return qualified.length > 0 && phrases.length > 1
      ? `${verb} ${phrases.join(', or ')},`
      : `${verb} ${phrases.join('')}`;
  });
  // Pressed only on the layer itself, the key brings it back, after its own press used it up.
  const again = key.routes.every((r) => r.via === layer) ? ' again' : '';
  const target = through.size > 0 ? [...through].join('; or ') : name(layer);
  return `${parts.join(' or ')} to reach ${target}${again}`.replace(/,\s+to reach/, ', to reach');
}
