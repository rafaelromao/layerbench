import type { z } from 'zod';
import type { Finger, Hand } from '../geometry/types.js';
import type { RuleSetSchema } from './serialize.js';

/**
 * Rule sets are data. Keys and enum values are the same snake_case strings the reference
 * implementation writes, so documents are interchangeable between the two engines. A rule set's
 * types are its schema's (`RuleSetSchema`, in serialize.ts): what parsing a document gives is what
 * the engine is typed to take, so the two cannot drift apart.
 */

export type RuleSet = z.infer<typeof RuleSetSchema>;

export type Rule = RuleSet['rules'][number];

export type Globals = Required<RuleSet['globals']>;

export type RuleSource = NonNullable<Rule['source']>;

/** The families a rule can name, in the order a view lists them. One that names none is `other`. */
export const RULE_FAMILIES = [
  'bigram',
  'skipgram',
  'trigram',
  'usage',
  'effort',
  'layer',
  'other',
] as const;

export type Family = NonNullable<Rule['family']>;

export type Aggregate = NonNullable<Rule['aggregate']>;

export type Unit = NonNullable<Rule['unit']>;

export type Bands = NonNullable<Rule['bands']>;

export type WeightSpec = NonNullable<Rule['weight']>;

/** Pairs that pull two fingers apart, and how: by the rows between the keys, or the columns. */
export type SpreadSpec = NonNullable<NonNullable<Rule['params']>['spreads']>[number];

/** A condition on an n-gram: all, any or none of some conditions, or a leaf of them. */
export type Predicate = NonNullable<Rule['where']>;

/** A predicate's conditions, every one of which must hold. */
export type PredicateLeaf = Exclude<
  Predicate,
  { all: unknown } | { any: unknown } | { none: unknown }
>;

export type Direction = NonNullable<PredicateLeaf['direction']>;

/** Numeric matcher. A bare number means equality. */
export type NumCond = NonNullable<PredicateLeaf['distance']>;

/** A number, or a reference to a rule-set global such as `"$global.lsb_adjacent_u"`. */
export type Num = Extract<NumCond, number | string>;

/** Set membership: a value, a list, or `{ in: [...] }`. */
export type SetCond = NonNullable<PredicateLeaf['hand']>;

/** The stats the engine computes (`evalStat`), the only ones a stat rule may name. */
export const STAT_KEYS = [
  'layer_taps_per_100',
  'one_shots_per_word',
  'wasted_one_shots_pct',
  'macro_pct',
  'adaptive_hit_rate',
  'combo_pct',
  'extra_keystrokes',
  'keystrokes',
  'hold_pct',
  'repeat_pct',
] as const;

export type StatKey = (typeof STAT_KEYS)[number];

/** The description the Composer gives every rule it makes, which says nothing of what one counts. */
export const COMPOSED_DESCRIPTION = 'Custom rule';

export interface BandResult {
  index: number | null;
  label: string | null;
  quality: 'good' | 'ok' | 'bad' | 'neutral';
  goodness?: number;
}

/**
 * How high each finger prefers to sit, the middle finger highest: the table a scissor rule carries.
 * It has no thumb, so a rule set's document says nothing of one; the engine takes a thumb as lowest
 * (`predicates.ts`).
 */
export const HEIGHT_PREFERENCE = { middle: 3, ring: 2, pinky: 1, index: 0 } as const;

export const DEFAULT_GLOBALS: Globals = {
  universe: 'no_space',
  cross_word: 'reset',
  skip_weights: [0.5, 0.25, 0.125],
  distance_model: 'euclid',
  lsb_adjacent_u: 2.0,
  lsb_semi_adjacent_u: 3.5,
  top_items: 12,
  space_per_word_in_keystrokes: false,
  untyped_in_keystrokes: false,
};

export interface RuleItem {
  label: string;
  keys: number[];
  /** The layer each of `keys` was pressed on, the one its key typed from. */
  layers?: number[];
  percent?: number;
  count?: number;
  distance?: number | null;
  /**
   * For a pair that ends on a key pressed to bring a layer on: what it was pressed for, the keys
   * pressed next, busiest first. Their percents add up to the pair's.
   */
  then?: RuleItemNext[];
}

/** A key pressed right after a pair that ends on a layer key, and its part of that pair. */
export interface RuleItemNext {
  label: string;
  /** Position of the key, and the layer it was pressed on. */
  key: number;
  layer: number;
  count: number;
  /** Share of the pair, 0–1. */
  share: number;
  /** Its part of the pair's percent. */
  percent: number;
}

export interface RuleResult {
  id: string;
  label: string;
  family: Family;
  value: number | null;
  unit: Unit;
  band: BandResult;
  items: RuleItem[];
  per_finger: Partial<Record<Finger, number>>;
  per_key: Record<number, number>;
  /** `per_key` for each layer: what was pressed on that layer, by the layer its key typed from. */
  per_layer_key: Record<number, Record<number, number>>;
  /**
   * What one unit of `per_key` / `per_layer_key` is worth in `value`'s unit. A key's part of the
   * value is its number times this, and the parts of every key on every layer add up to the value.
   * Null where the value is not a sum over keys: spreads, ratios, runs, words and most counters.
   */
  key_scale: number | null;
  per_hand: Partial<Record<Hand, number>>;
  breakdown: Record<string, number>;
  /**
   * What `breakdown` is keyed by, where the rule breaks its n-grams down by something: rows,
   * columns (thumb presses keyed `thumb`, outside the columns), layers, key kinds or hands. Absent
   * where the breakdown is something else, a stat's or a run histogram's.
   */
  breakdown_by?: NonNullable<Rule['breakdown_by']>;
  note: string | null;
  enabled: boolean;
  score_weight: number;
  normalized: null;
}

export interface Score {
  enabled: boolean;
  value: number | null;
}
