import type { DistanceModel } from '../geometry/distance.js';
import type { Finger, GeometryKey, Hand } from '../geometry/types.js';
import { adjacentFingers, FINGER_RANK, samePhysicalKey } from '../geometry/types.js';
import type { CompiledLayout, PositionInfo } from '../layout/compile.js';
import type { Press } from '../presses/press-log.js';
import type { KeyKind } from '../sim/machine.js';

/**
 * Everything a rule predicate can ask about one press: where it sits, which finger presses it,
 * which layer it resolved on. Built once per analysis from the press log and the compiled layout.
 */
export interface Attrs {
  id: number;
  pos: number;
  layer: number;
  key_kind: KeyKind;
  output: Press['output'];
  label: string;
  /** The layer it was pressed for, if it typed nothing and named one. */
  reaches: number | null;
  hand: Hand | 'both';
  fingers: Finger[];
  /** Set only when exactly one finger presses the position; chords leave it null. */
  finger: Finger | null;
  rank: number;
  x: number;
  y: number;
  row: number;
  col: number;
  thumb: boolean;
  home: boolean;
  inner: boolean;
  members: number[];
}

function worstRank(fingers: Finger[]): number {
  if (fingers.length === 0) return 0;
  return Math.max(...fingers.map((f) => FINGER_RANK[f]));
}

/** Where a press is and which fingers make it, of the attributes. */
function placeOf(at: number, pos: PositionInfo) {
  const { hand, fingers, x, y, row, col, thumb, home, inner, members } = pos;
  const finger = fingers.length === 1 ? fingers[0] : null;
  const rank = finger ? FINGER_RANK[finger] : worstRank(fingers);
  return { pos: at, hand, fingers, finger, rank, x, y, row, col, thumb, home, inner, members };
}

/** Attributes indexed by press id. */
export function buildAttrs(compiled: CompiledLayout, presses: readonly Press[]): Attrs[] {
  const out: Attrs[] = [];
  for (const lk of presses) {
    out[lk.id] = {
      id: lk.id,
      layer: lk.layer,
      key_kind: lk.kind,
      output: lk.output,
      label: lk.label,
      reaches: lk.reaches,
      ...placeOf(lk.pos, compiled.positions[lk.pos]),
    };
  }
  return out;
}

/** The keys of a press, each as a press of its own by its finger: itself, or a chord's one by one. */
export function keyPresses(compiled: CompiledLayout, press: Attrs): Attrs[] {
  if (press.members.length === 1) return [press];
  // A key has the same place among the positions as among the keys.
  return press.members.map((key) => ({ ...press, ...placeOf(key, compiled.positions[key]) }));
}

/** Same finger: any shared finger, so a chord counts as the worst case. */
export function sameFinger(a: Attrs, b: Attrs): boolean {
  return a.fingers.some((f) => b.fingers.includes(f));
}

/** Identical positions, or a chord and its own physical member. */
export function sameKey(a: Attrs, b: Attrs): boolean {
  return a.pos === b.pos || samePhysicalKey(a.members, b.members);
}

/**
 * For a single key beside a chord, project the chord onto the member pressed by that key's finger.
 * Prefer an identical member, otherwise the nearest same-finger member (stable member order on ties).
 * Other pairs keep their existing geometry.
 */
export function physicalPair(
  a: Attrs,
  b: Attrs,
  keys: readonly GeometryKey[] = [],
): [
  Pick<Attrs, 'x' | 'y' | 'row' | 'col' | 'hand'>,
  Pick<Attrs, 'x' | 'y' | 'row' | 'col' | 'hand'>,
] {
  const member = (chord: Attrs, single: Attrs): GeometryKey | undefined => {
    if (chord.members.length < 2 || single.members.length !== 1) return undefined;
    const exact = chord.members.includes(single.members[0]) ? keys[single.members[0]] : undefined;
    if (exact) return exact;
    let best: GeometryKey | undefined;
    let distance = Infinity;
    for (const id of chord.members) {
      const key = keys[id];
      if (!key || key.finger !== single.finger) continue;
      const d = (key.x - single.x) ** 2 + (key.y - single.y) ** 2;
      if (d < distance) {
        best = key;
        distance = d;
      }
    }
    return best;
  };
  return [member(a, b) ?? a, member(b, a) ?? b];
}

/** The fingers that press both: a chord's other fingers are not among them. */
export function sharedFingers(a: Attrs, b: Attrs): Finger[] {
  return a.fingers.filter((f) => b.fingers.includes(f));
}

export function sameHand(a: Attrs, b: Attrs): boolean {
  return a.hand !== 'both' && a.hand === b.hand;
}

export function adjacentFingerPair(a: Attrs, b: Attrs): boolean {
  if (!a.finger || !b.finger) return false;
  return adjacentFingers(a.finger, b.finger);
}

export function rankDelta(a: Attrs, b: Attrs): number {
  return Math.abs(a.rank - b.rank);
}

/** Direction of a same-hand pair: inward means moving toward the thumb. */
export function pairDirection(a: Attrs, b: Attrs): 'inward' | 'outward' | 'same' | 'none' {
  if (!sameHand(a, b)) return 'none';
  if (b.rank > a.rank) return 'inward';
  if (b.rank < a.rank) return 'outward';
  return 'same';
}

/** Distance between two keys in key units. Undefined across hands. */
export function attrDistance(
  a: Attrs,
  b: Attrs,
  model: DistanceModel = 'euclid',
  keys?: readonly GeometryKey[],
): number | null {
  const [from, to] = physicalPair(a, b, keys);
  if (from.hand === 'both' || from.hand !== to.hand) return null;
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (model === 'squared') return dx * dx + dy * dy;
  if (model === 'manhattan') return Math.abs(dx) + Math.abs(dy);
  return Math.sqrt(dx * dx + dy * dy);
}
