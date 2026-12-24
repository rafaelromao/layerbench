import type { Finger } from '../geometry/types.js';
import type { PressId, PressLog } from '../presses/press-log.js';

export interface WordTrace {
  word: string;
  count: number;
  /** Number of physical presses for one occurrence. */
  presses: number;
  /** Press ids of one occurrence (first seen). */
  keys: number[];
  /** As `PressStream.holds`, by place in `keys`, of the holds the word made. None where it made none. */
  holds?: PressStream['holds'];
}

export interface RunStats {
  /** Histogram of same-hand run lengths (index = length). */
  handRuns: number[];
  /** Same-hand strings (≥ 4 keys) → count. */
  handStrings: Map<string, number>;
  /** Histogram of same-finger run lengths. */
  fingerRuns: number[];
  /** Layer run lengths (consecutive presses resolved on the same non-base layer). */
  layerRuns: number[];
}

export interface FingerTravel {
  /** Cumulative Euclidean travel (U) from the finger's previous key, never reset. */
  continuous: Record<Finger, number>;
  /** Same, but fingers return to their home key at every word start (cyanophage-like). */
  resetAtWord: Record<Finger, number>;
  usage: Record<Finger, number>;
  /**
   * The same travel by the key it went to: indexed by press id, then by the key's place among the
   * keys a press makes (one for a single key, each of a chord's). Kept by press, so a swap
   * re-scored over the same press log carries each key's travel with it.
   */
  byKey: { continuous: number[][]; resetAtWord: number[][] };
  /** The presses in the order they were made: what a travel that returns home is read from. */
  stream: PressStream;
  /** The key each finger rests on, or -1 where it has none. */
  rest: Record<Finger, number>;
}

/** The longest gap, in presses, after which a finger is still on its way home: skip-3-grams. */
export const MAX_MOVE_GAP = 3;

/** A key a finger was still on, and how many presses were made since it let go: none while it holds. */
export interface HeldBefore {
  press: PressId;
  gap: number;
}

/**
 * Every press made, in order, spaces and other words' presses included. Kept by press rather than by
 * key or finger, so a swap re-scored over the same press log reads each finger's way anew.
 */
export interface PressStream {
  presses: PressId[];
  /** By place in `presses`: the keys held then, or let go of within the last `MAX_MOVE_GAP` presses. */
  holds: Map<number, HeldBefore[]>;
}

export interface SimulationStats {
  symbols: number;
  words: number;
  keystrokes: number;
  space_presses: number;
  layer_taps: number;
  one_shot_activations: number;
  wasted_one_shots: number;
  hold_presses: number;
  chords: number;
  macro_presses: number;
  adaptive_presses: number;
  adaptive_trigger_hits: number;
  repeat_presses: number;
  per_layer: number[];
  unproducible: Map<string, number>;
  /** Punctuation the layout cannot type that is let go, `?` and `!` by default: not typed either. */
  soft_dropped: Map<string, number>;
}

export interface SimulationTables {
  /** Everything the text pressed. */
  presses: PressLog;
  runs: RunStats;
  words: Map<string, WordTrace>;
  travel: FingerTravel;
  stats: SimulationStats;
}
