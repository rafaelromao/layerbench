import { keyDistance } from '../geometry/distance.js';
import { FINGER_RANK, type Finger, type FingerName, fingerName } from '../geometry/types.js';
import type { CompiledLayout } from '../layout/compile.js';
import type { PressId } from '../presses/press-log.js';
import { MAX_MOVE_GAP, type PressStream } from '../tables/tables.js';
import { type Attrs, adjacentFingerPair } from './attrs.js';
import { chordShares } from './effort.js';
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
 * Each is multiplied by how much slower the finger is than the fastest.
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

/** Presses in the order they were made, and what each is. */
export interface Typed {
  presses: readonly PressId[];
  attrs: readonly (Attrs | undefined)[];
  /** The keys still held, or just let go of, at a place. */
  holds?: PressStream['holds'];
}

/** Whether a rule's `params` are of the work of the fingers, and not of a cost for each key. */
export function hasFingerWork(params: Rule['params']): boolean {
  return [params?.finger_speed, params?.press_depth, params?.spreads].some((p) => p !== undefined);
}

export class FingerWork {
  private readonly slowness = new Map<Finger, number>();
  private readonly speeds: Partial<Record<FingerName, number>>;
  private readonly fastest: number;
  private readonly depth: number;

  constructor(
    private readonly compiled: CompiledLayout,
    private readonly rest: Readonly<Record<Finger, number>>,
    private readonly globals: Globals,
    params: Rule['params'],
  ) {
    this.speeds = params?.finger_speed ?? {};
    this.fastest = Math.max(0, ...Object.values(this.speeds));
    this.depth = params?.press_depth ?? 0;
  }

  /** How many times an even move costs this finger what it costs the fastest one. */
  slow(finger: Finger): number {
    let s = this.slowness.get(finger);
    if (s === undefined) {
      const speed = this.speeds[fingerName(finger)];
      s = speed ? this.fastest / speed : 1;
      this.slowness.set(finger, s);
    }
    return s;
  }

  private distance(a: number, b: number): number {
    const { keys } = this.compiled;
    if (a < 0 || a === b) return 0;
    return keyDistance(keys[a], keys[b], this.globals.distance_model) ?? 0;
  }

  /** The key of a press this finger makes, or -1. */
  private keyOf(press: Attrs | undefined, finger: Finger): number {
    if (press) for (const m of press.members) if (this.compiled.keys[m].finger === finger) return m;
    return -1;
  }

  /** What one key costs its finger, from the last key it pressed or held before place `at`. */
  private key(member: number, at: number, { attrs, presses, holds }: Typed): number {
    const { finger } = this.compiled.keys[member];
    const held = holds?.get(at);
    let from = -1;
    let gap = 0;
    for (; gap <= MAX_MOVE_GAP; gap++) {
      from = this.keyOf(attrs[presses[at - 1 - gap]], finger);
      if (from < 0 && held)
        for (const h of held)
          if (h.gap === gap && from < 0) from = this.keyOf(attrs[h.press], finger);
      if (from >= 0) break;
    }
    // How much of the way is from there: all of it for the press just before.
    const there = from < 0 ? 0 : gap === 0 ? 1 : (this.globals.skip_weights[gap - 1] ?? 0);
    const reach =
      (there > 0 ? there * this.distance(from, member) : 0) +
      (there < 1 ? (1 - there) * this.distance(this.rest[finger], member) : 0);
    return this.slow(finger) * (reach + this.depth);
  }

  /** What each key of the press at a place costs, a chord's at their shares, as the other Effort's. */
  press(members: readonly number[], at: number, typed: Typed): number[] {
    const costs = members.map((m) => this.key(m, at, typed));
    return costs.length > 1 ? chordShares(costs) : costs;
  }

  /** What a pair's spread costs each of its two fingers. */
  spread(spec: SpreadSpec, a: Attrs, b: Attrs): [number, number] {
    if (!a.finger || !b.finger) return [0, 0];
    const apart =
      spec.by === 'rows'
        ? Math.abs(a.row - b.row)
        : Math.max(
            0,
            Math.abs(a.x - b.x) - Math.abs(FINGER_RANK[a.finger] - FINGER_RANK[b.finger]),
          );
    const half = (apart * pairWeight(spec.weight, a, b)) / 2;
    return [half * this.slow(a.finger), half * this.slow(b.finger)];
  }
}

function pairWeight(w: WeightSpec | null | undefined, a: Attrs, b: Attrs): number {
  if (!w) return 1;
  const own = adjacentFingerPair(a, b) ? w.adjacent_fingers : w.non_adjacent_fingers;
  return own ?? w.default ?? 1;
}
