import { keyDistance } from '../geometry/distance.js';
import {
  FINGER_RANK,
  FINGERS,
  type Finger,
  type FingerName,
  fingerName,
} from '../geometry/types.js';
import type { CompiledLayout } from '../layout/compile.js';
import type { PressId } from '../presses/press-log.js';
import { MAX_MOVE_GAP, type PressStream } from '../tables/tables.js';
import { type Attrs, adjacentFingerPair, keyPresses } from './attrs.js';
import type { CompiledPredicate } from './predicates.js';
import type { Globals, Rule, SpreadSpec, WeightSpec } from './types.js';

/**
 * The work of typing a text, in one unit, the distance fingers move in key widths: the Layouts Doc
 * rule set's Effort. It has no cost per key, and nothing in it knows a layout or a letter.
 *
 * - **Reach.** A finger rests on its home key (Doc §1.2). It goes to a key from where it is, not from
 *   the home row (§4.6): from its last key when it pressed that one just before, and from nearer home
 *   the more presses have passed, as "it gives our finger more time to go back" (§4.5). How near is
 *   the Doc's own example weights for skipgrams, 1, ½, ¼, ⅛ (§4.6, the global `skip_weights`): that
 *   share of the way from its last key, the rest from home. Reading them so is LayerBench's.
 * - **Press.** Every press goes down a key's depth, whichever key it is: a letter, a layer key tapped
 *   or held, a thumb. A finger holding a key is on it until it lets go.
 * - **Spread.** Two fingers of a hand pulled apart by consecutive keys: the pairs the Doc calls
 *   scissors, by the rows between them (§6.2, §6.7), and lateral stretches, by the columns past the
 *   fingers' own (§7.2). Each finger makes half of it.
 *
 * Each is multiplied by how much slower the finger is than the fastest. A combo is each of its keys:
 * every finger of it goes its own way, presses its own key, and may be pulled apart from the finger of
 * the press before or after.
 */

/**
 * How fast each finger is, for how much slower than the fastest. The Doc ranks the fingers and gives
 * no figure: it prefers the index and the middle finger (§4.1), and calls the thumb strong (§12.3).
 * The fingers' are Genkey's (`KPS`, keys per second, in its `config.toml`): the analyzer the Doc
 * links for finger speed (§4.6) and takes its own SFB from (§13.3). Genkey has no thumb. Its figure
 * here is LayerBench's reading of the Doc: strong, so the lower of the two strong fingers'.
 */
export const FINGER_SPEED: Readonly<Record<FingerName, number>> = {
  pinky: 1.5,
  ring: 3.6,
  middle: 4.8,
  index: 5.5,
  thumb: 4.8,
};

/** A standard switch goes down 4 mm, and keys are 19.05 mm apart. */
export const PRESS_DEPTH = 0.21;

/** A spread a rule counts, with its condition read. */
export interface Spread {
  spec: SpreadSpec;
  match: CompiledPredicate;
}

/** Presses in the order they were made. */
export interface Typed {
  presses: readonly PressId[];
  /** The keys still held, or just let go of, at a place. */
  holds?: PressStream['holds'];
}

/** Whether a rule's `params` are of the work of the fingers, and not of a cost for each key. */
export function hasFingerWork(params: Rule['params']): boolean {
  return [params?.finger_speed, params?.press_depth, params?.spreads].some((p) => p !== undefined);
}

export class FingerWork {
  /** By key: how many times an even move costs its finger what it costs the fastest one. */
  private readonly slow: readonly number[];
  /** By key: the way from its finger's home key. */
  private readonly fromHome: readonly number[];
  /** By two keys, one after the other: the way between them, once it has been asked for. */
  private readonly ways: Float64Array;
  private readonly depth: number;
  /** By key: its finger, as a number, which compares faster than its name. */
  private readonly fingers: readonly number[];
  /** By press: the one key it is of, or -1 where it is of more. */
  private readonly only: Int32Array;
  /** By press: its keys, each as a press of its own, once they have been asked for. */
  private readonly pressed: Attrs[][] = [];

  constructor(
    private readonly compiled: CompiledLayout,
    private readonly attrs: readonly Attrs[],
    rest: Readonly<Record<Finger, number>>,
    private readonly globals: Globals,
    params: Rule['params'],
  ) {
    const { keys } = compiled;
    const speeds = params?.finger_speed ?? {};
    const fastest = Math.max(0, ...Object.values(speeds));
    this.slow = keys.map(({ finger }) => {
      const speed = speeds[fingerName(finger)];
      return speed ? fastest / speed : 1;
    });
    this.ways = new Float64Array(keys.length * keys.length).fill(-1);
    this.fromHome = keys.map(({ finger }, k) => (rest[finger] < 0 ? 0 : this.way(rest[finger], k)));
    this.depth = params?.press_depth ?? 0;
    this.fingers = keys.map(({ finger }) => FINGERS.indexOf(finger));
    this.only = Int32Array.from(attrs, ({ members }) => (members.length === 1 ? members[0] : -1));
  }

  private way(a: number, b: number): number {
    const { keys } = this.compiled;
    const at = a * keys.length + b;
    if (this.ways[at] < 0)
      this.ways[at] =
        a === b ? 0 : (keyDistance(keys[a], keys[b], this.globals.distance_model) ?? 0);
    return this.ways[at];
  }

  /** The key of a press this finger makes, or -1. */
  private keyOf(press: PressId, finger: number): number {
    const { fingers } = this;
    const k = this.only[press];
    if (k >= 0) return fingers[k] === finger ? k : -1;
    for (const m of this.attrs[press].members) if (fingers[m] === finger) return m;
    return -1;
  }

  /** What one key costs its finger, from the last key it pressed or held before place `at`. */
  key(member: number, at: number, { presses, holds }: Typed): number {
    const finger = this.fingers[member];
    const held = holds?.size ? holds.get(at) : undefined;
    let from = -1;
    let gap = 0;
    for (; gap <= MAX_MOVE_GAP; gap++) {
      if (gap < at) from = this.keyOf(presses[at - 1 - gap], finger);
      if (from < 0 && held)
        for (const h of held) if (h.gap === gap && from < 0) from = this.keyOf(h.press, finger);
      if (from >= 0) break;
    }
    // How much of the way is from there: all of it for the press just before.
    const there = from < 0 ? 0 : gap === 0 ? 1 : (this.globals.skip_weights[gap - 1] ?? 0);
    const reach =
      (there > 0 ? there * this.way(from, member) : 0) +
      (there < 1 ? (1 - there) * this.fromHome[member] : 0);
    return this.slow[member] * (reach + this.depth);
  }

  /**
   * Gives `each` what two presses in a row cost by pulling fingers apart, for every finger of `a` with
   * every finger of `b`, by the place of their keys in the press. A finger on two keys of a combo is
   * pulled once, from the one it is pulled from the most.
   */
  spread(
    spreads: readonly Spread[],
    a: Attrs,
    b: Attrs,
    each: (i: number, j: number, costs: [number, number]) => void,
  ): void {
    const [from, to] = [this.keysOf(a), this.keysOf(b)];
    const pulled: { i: number; j: number; costs: [number, number] }[] = [];
    from.forEach((x, i) => {
      to.forEach((y, j) => {
        const costs = this.pull(spreads, x, y);
        if (costs[0] + costs[1] === 0) return;
        const same = pulled.findIndex(
          (p) => from[p.i].finger === x.finger && to[p.j].finger === y.finger,
        );
        if (same < 0) pulled.push({ i, j, costs });
        else if (costs[0] + costs[1] > pulled[same].costs[0] + pulled[same].costs[1])
          pulled[same] = { i, j, costs };
      });
    });
    for (const { i, j, costs } of pulled) each(i, j, costs);
  }

  private keysOf(press: Attrs): readonly Attrs[] {
    this.pressed[press.id] ??= keyPresses(this.compiled, press);
    return this.pressed[press.id];
  }

  /** What pulling the fingers of two keys apart costs each of them, in every way it does. */
  private pull(spreads: readonly Spread[], a: Attrs, b: Attrs): [number, number] {
    if (!a.finger || !b.finger) return [0, 0];
    let half = 0;
    for (const { spec, match } of spreads) {
      if (!match([a, b])) continue;
      const apart =
        spec.by === 'rows'
          ? Math.abs(a.row - b.row)
          : Math.max(
              0,
              Math.abs(a.x - b.x) - Math.abs(FINGER_RANK[a.finger] - FINGER_RANK[b.finger]),
            );
      half += (apart * pairWeight(spec.weight, a, b)) / 2;
    }
    return [half * this.slow[a.members[0]], half * this.slow[b.members[0]]];
  }
}

function pairWeight(w: WeightSpec | null | undefined, a: Attrs, b: Attrs): number {
  if (!w) return 1;
  const own = adjacentFingerPair(a, b) ? w.adjacent_fingers : w.non_adjacent_fingers;
  return own ?? w.default ?? 1;
}
