import { z } from 'zod';
import { FINGER_NAMES } from '../geometry/types.js';
import { messageOf } from '../layout/compile.js';
import { tellIssues } from '../layout/issues.js';
import { SHAPES } from '../presses/press-log.js';
import { type RenumberedRule, withOwnIds } from './own-ids.js';
import { layoutsDoc } from './presets.js';
import { DEFAULT_GLOBALS, RULE_FAMILIES, type RuleSet, STAT_KEYS } from './types.js';

/**
 * Rule sets are stored as JSON with the same snake_case keys and enum values used in memory, so
 * serialization is validation plus `JSON.parse`, with no key mapping. The schema is also where the
 * rule-set types come from (`types.ts`): what parsing a document gives is what the engine is typed
 * to take, so the two cannot drift apart.
 */

/** A number, or a reference to a rule-set global such as `"$global.lsb_adjacent_u"`. */
const NumSchema = z.union([z.number(), z.string().regex(/^\$global\./)]);

/** Numeric matcher. A bare number means equality. */
const NumCondSchema = z.union([
  NumSchema,
  z.object({ abs: NumSchema }),
  z.object({ abs_min: NumSchema, abs_max: NumSchema.optional() }),
  z.object({ abs_max: NumSchema }),
  z.object({ eq: NumSchema }),
  z.object({
    min: NumSchema.optional(),
    max: NumSchema.optional(),
    gt: NumSchema.optional(),
    lt: NumSchema.optional(),
  }),
]);

/** Set membership: a value, a list, or `{ in: [...] }`. */
const SetCondSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.union([z.string(), z.number()])),
  z.object({ in: z.array(z.union([z.string(), z.number()])) }),
]);

const LeafSchema = z
  .object({
    /** Restrict the predicate to these n-gram positions (0-based). */
    at: z.array(z.number().int()).optional(),
    hand: SetCondSchema.optional(),
    finger: SetCondSchema.optional(),
    includes_finger: SetCondSchema.optional(),
    finger_name: SetCondSchema.optional(),
    includes_finger_name: SetCondSchema.optional(),
    finger_name_pair: z.array(z.string()).optional(),
    row: SetCondSchema.optional(),
    col: SetCondSchema.optional(),
    layer: SetCondSchema.optional(),
    any_layer: SetCondSchema.optional(),
    key_kind: SetCondSchema.optional(),
    any_key_kind: SetCondSchema.optional(),
    is_thumb: z.boolean().optional(),
    trigram_key: z.boolean().optional(),
    any_thumb: z.boolean().optional(),
    is_home: z.boolean().optional(),
    is_inner: z.boolean().optional(),
    any_inner: z.boolean().optional(),
    is_chord: z.boolean().optional(),
    same_hand: z.boolean().optional(),
    same_finger: z.boolean().optional(),
    /** Identical positions, or a single key repeated as a member of a chord. */
    same_key: z.boolean().optional(),
    adjacent_fingers: z.boolean().optional(),
    rank_delta: NumCondSchema.optional(),
    row_delta: NumCondSchema.optional(),
    col_delta: NumCondSchema.optional(),
    x_distance: NumCondSchema.optional(),
    y_distance: NumCondSchema.optional(),
    distance: NumCondSchema.optional(),
    direction: z.enum(['inward', 'outward', 'same', 'none']).optional(),
    hand_pattern: z.string().optional(),
    monotone: z.boolean().optional(),
    changes_direction: z.boolean().optional(),
    distinct_fingers: z.boolean().optional(),
    finger_height_preference: z.literal('violated').optional(),
  })
  .strict();

/** A condition on an n-gram: all, any or none of some conditions, or a leaf of them. */
const PredicateSchema = z.union([
  z.object({
    get all(): z.ZodArray<typeof PredicateSchema> {
      return z.array(PredicateSchema);
    },
  }),
  z.object({
    get any(): z.ZodArray<typeof PredicateSchema> {
      return z.array(PredicateSchema);
    },
  }),
  z.object({
    get none(): z.ZodArray<typeof PredicateSchema> {
      return z.array(PredicateSchema);
    },
  }),
  LeafSchema,
]);

const BandsSchema = z.object({
  direction: z.enum(['lower_is_better', 'higher_is_better']).optional(),
  bounds: z.array(z.number()),
  labels: z.array(z.string()).optional(),
});

const WeightSchema = z.object({
  adjacent_fingers: z.number().optional(),
  non_adjacent_fingers: z.number().optional(),
  default: z.number().optional(),
});

const RuleFields = z.object({
  id: z.string(),
  label: z.string().optional(),
  description: z.string().optional(),
  family: z.enum(RULE_FAMILIES).optional(),
  enabled: z.boolean().optional(),
  source: z.enum(['ngram', 'run', 'word', 'stat', 'travel']).optional(),
  ngram: z
    .object({
      n: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      skip: z.union([z.number().int(), z.array(z.number().int())]).optional(),
    })
    .optional(),
  where: PredicateSchema.nullable().optional(),
  weight: WeightSchema.nullable().optional(),
  aggregate: z
    .enum([
      'percent_of_ngrams',
      'percent_of_keystrokes',
      'percent_of_symbols',
      'count',
      'per100',
      'sum_distance',
      'mean_distance',
      'per_finger',
      'per_hand',
      'per_layer',
      'per_row',
      'per_col',
      'weighted_sum',
      'ratio',
      'histogram',
      'top_strings',
    ])
    .optional(),
  aggregate_opts: z
    .object({
      /** Credit each hand with half a two-handed chord in a per-hand split. */
      split_two_hand_combos: z.boolean().optional(),
      numerator: z.string().optional(),
      denominator: z.string().optional(),
      per: z.enum(['symbols', 'keystrokes', 'words']).optional(),
      /**
       * The n-grams the rule counts over, when not all of them. What `percent_of_ngrams` and
       * `sum_distance` divide by, a key's part of the value (`key_scale`) and an item's percent are
       * then of the n-grams this matches: of single keys and trigrams, those pressed; of pairs, the
       * same share of the text's pairs. The other aggregates divide by what they name (keystrokes,
       * symbols, the matched n-grams themselves), so their value does not read it, though their
       * items' percents do, but for `percent_of_symbols`, whose items stay shares of the text's
       * symbols. `where` should select among these n-grams, or a share can pass 100.
       */
      of: PredicateSchema.optional(),
    })
    .optional(),
  breakdown_by: z.enum(['layer', 'row', 'col', 'key_kind', 'hand']).optional(),
  // Effort tables are keyed by key id, so unknown keys are data, not errors.
  params: z
    .object({
      effort: z.record(z.string(), z.number()).optional(),
      finger_height_preference: z.record(z.string(), z.number()).optional(),
      /** How fast each finger is. A move counts for more on a finger slower than the fastest. */
      finger_speed: z.partialRecord(z.enum(FINGER_NAMES), z.number().positive()).optional(),
      /** How far a finger goes down to press a key, in key units: what every press costs. */
      press_depth: z.number().optional(),
      /** Pairs of keys that pull two fingers of a hand apart, and how far. */
      spreads: z
        .array(
          z.object({
            name: z.string(),
            where: PredicateSchema,
            weight: WeightSchema.nullable().optional(),
            /** The rows between the two keys, or the columns past the fingers' own. */
            by: z.enum(['rows', 'columns']),
          }),
        )
        .optional(),
    })
    .optional(),
  scale: z.number().optional(),
  bands: BandsSchema.nullable().optional(),
  score: z.object({ weight: z.number() }).optional(),
  unit: z.enum(['percent', 'ratio', 'distance', 'length', 'per100', 'effort', 'count']).optional(),
  // A stat rule's must be one the engine computes (`STAT_KEYS`): `misreportsOf` says so.
  stat: z.string().optional(),
  /**
   * Where a finger's way to a key starts: from its last key (`continuous`), from its home key at
   * every word (`reset_at_word`), or, `returning`, from between the two, nearer its home key the
   * longer ago it pressed (`finger-work.ts`), with the presses and the spreads of `params`.
   */
  travel_mode: z.enum(['continuous', 'reset_at_word', 'returning']).optional(),
  run: z
    .object({
      by: z.enum(['hand', 'finger', 'layer']).optional(),
      min_len: z.number().int().optional(),
    })
    .optional(),
  min_length: z.number().int().optional(),
  min_count: z.number().int().optional(),
});

/** A fault of a rule, where it is and what is wrong. */
interface Fault {
  path: (string | number)[];
  message: string;
}

/** The gaps between the two keys of a pair the press log counts: `skip1` is 1, and so on. */
const SKIPS = SHAPES.flatMap((shape) => (shape.startsWith('skip') ? [Number(shape.slice(4))] : []));

/** `1, 2 or 3`. */
const listed = (items: readonly (string | number)[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
    : `${items[0]}`;

type Leaf = z.output<typeof LeafSchema>;

/**
 * What each condition of a leaf reads (`leaf()` in predicates.ts): each key `at` selects (every key
 * without it), each pair of consecutive keys it selects, or the whole n-gram, whatever it selects.
 */
const READS: Record<Exclude<keyof Leaf, 'at'>, 'keys' | 'pairs' | 'ngram'> = {
  hand: 'keys',
  finger: 'keys',
  includes_finger: 'keys',
  finger_name: 'keys',
  includes_finger_name: 'keys',
  row: 'keys',
  col: 'keys',
  layer: 'keys',
  any_layer: 'keys',
  key_kind: 'keys',
  any_key_kind: 'keys',
  is_thumb: 'keys',
  trigram_key: 'keys',
  any_thumb: 'keys',
  is_home: 'keys',
  is_inner: 'keys',
  any_inner: 'keys',
  is_chord: 'keys',
  distinct_fingers: 'keys',
  same_hand: 'pairs',
  same_finger: 'pairs',
  same_key: 'pairs',
  adjacent_fingers: 'pairs',
  rank_delta: 'pairs',
  row_delta: 'pairs',
  col_delta: 'pairs',
  x_distance: 'pairs',
  y_distance: 'pairs',
  distance: 'pairs',
  direction: 'pairs',
  finger_name_pair: 'pairs',
  finger_height_preference: 'pairs',
  hand_pattern: 'ngram',
  monotone: 'ngram',
  changes_direction: 'ngram',
};

/** Every leaf of a condition, with where it is: walked without recursion, however deep it nests. */
function leavesOf(
  pred: z.output<typeof PredicateSchema> | null | undefined,
  path: (string | number)[],
): { leaf: Leaf; path: (string | number)[] }[] {
  const out: { leaf: Leaf; path: (string | number)[] }[] = [];
  const todo = pred ? [{ pred, path }] : [];
  for (let next = todo.pop(); next; next = todo.pop()) {
    const p = next.pred;
    const parts =
      'all' in p
        ? ['all', p.all]
        : 'any' in p
          ? ['any', p.any]
          : 'none' in p
            ? ['none', p.none]
            : null;
    if (!parts) out.push({ leaf: p as Leaf, path: next.path });
    else
      for (const [i, part] of (parts[1] as (typeof p)[]).entries())
        todo.push({ pred: part, path: [...next.path, parts[0] as string, i] });
  }
  return out;
}

/** The conditions that compare a number, which may be a global's: `"$global.<name>"`. */
const NUMERIC = [
  'rank_delta',
  'row_delta',
  'col_delta',
  'x_distance',
  'y_distance',
  'distance',
] as const satisfies readonly (keyof Leaf)[];

/** What `"$global.<name>"` reads, as the engine resolves it: a global, or what any object has. */
const globalOf = (ref: string): unknown =>
  (DEFAULT_GLOBALS as unknown as Record<string, unknown>)[ref.slice('$global.'.length)];

/** The globals of each kind, to say which a condition can name. */
const globalsHolding = (kind: string) =>
  listed(Object.entries(DEFAULT_GLOBALS).flatMap(([k, v]) => (typeof v === kind ? [k] : [])));

/** What a leaf of a rule over n-grams of `n` keys would throw on, where it is. */
function leafFaults(leaf: Leaf, path: (string | number)[], n: number): Fault[] {
  const faults: Fault[] = [];
  const { at } = leaf;
  // A global compared as a whole is looked into for `abs`, `min`…, which throws on anything that
  // is not a number or an object. It is read over pairs, so only where two keys or more are
  // selected.
  for (const name of NUMERIC) {
    const ref = leaf[name];
    if (typeof ref !== 'string' || (at?.length ?? n) < 2) continue;
    const value = globalOf(ref);
    const object = (typeof value === 'object' && value !== null) || typeof value === 'function';
    if (typeof value !== 'number' && !object)
      faults.push({
        path: [...path, name],
        message: `"${ref}" is not a number: name one of ${globalsHolding('number')}`,
      });
  }
  // A pattern is read letter by letter, whatever is selected: a global's must be text, or a list.
  const pattern = leaf.hand_pattern;
  if (pattern?.startsWith('$global.')) {
    const value = globalOf(pattern);
    if (typeof value !== 'string' && !Array.isArray(value))
      faults.push({
        path: [...path, 'hand_pattern'],
        message: `"${pattern}" is not a pattern: name one of ${globalsHolding('string')}`,
      });
  }
  if (at) {
    // A key past the n-gram is read as nothing, which throws where a condition reads that key.
    const reads = new Set(
      Object.keys(leaf).flatMap((k) => (k === 'at' ? [] : [READS[k as keyof typeof READS]])),
    );
    if (reads.has('keys') || (reads.has('pairs') && at.length >= 2)) {
      const keys = n === 1 ? 'one key, 0' : `keys 0 to ${n - 1}`;
      for (const [j, i] of at.entries())
        if (i < 0 || i >= n)
          faults.push({
            path: [...path, 'at', j],
            message: `the rule's n-grams have ${keys}; there is no key ${i}`,
          });
    }
  }
  return faults;
}

/**
 * What the engine would throw on when it analyzed the rule, where it is in the rule. The engine
 * reads a rule's `ngram`, `where` and `aggregate_opts.of` only when it counts the rule over
 * n-grams: enabled, not a ratio, of the source `ngram` (`evaluate`, `evaluateFocus`); and its
 * conditions only when there are n-grams to match. A rule on the work of the fingers reads the
 * conditions of its `spreads`, over pairs. Only what throws is a fault here: a rule that
 * analyzes and misreports is read as it is.
 */
function faultsOf(rule: z.output<typeof RuleFields>): Fault[] {
  if (rule.enabled === false || rule.aggregate === 'ratio') return [];
  const faults: Fault[] = [];
  if (rule.travel_mode === 'returning' || rule.source === 'word')
    for (const [i, { where }] of (rule.params?.spreads ?? []).entries())
      for (const { leaf, path } of leavesOf(where, ['params', 'spreads', i, 'where']))
        faults.push(...leafFaults(leaf, path, 2));
  if ((rule.source ?? 'ngram') !== 'ngram') return faults;
  const n = rule.ngram?.n ?? 2;
  const skip = rule.ngram?.skip ?? 0;
  // Pairs are read from the table of a gap: one above 0, or each one listed. Up to 0, adjacent
  // pairs.
  const gap = (k: number, path: (string | number)[]) => {
    if (!SKIPS.includes(k))
      faults.push({ path, message: `a skipgram skips ${listed(SKIPS)} keys, not ${k}` });
  };
  if (n === 2) {
    if (Array.isArray(skip)) for (const [i, k] of skip.entries()) gap(k, ['ngram', 'skip', i]);
    else if (skip > 0) gap(skip, ['ngram', 'skip']);
  }
  // A list of no gaps counts no pairs, so no condition is ever matched.
  if (n === 2 && Array.isArray(skip) && skip.length === 0) return faults;
  for (const { leaf, path } of [
    ...leavesOf(rule.where, ['where']),
    ...leavesOf(rule.aggregate_opts?.of, ['aggregate_opts', 'of']),
  ])
    faults.push(...leafFaults(leaf, path, n));
  return faults;
}

/**
 * What would make the engine report a rule wrongly without a word, where it is in the rule: bands
 * whose bounds do not ascend (a value would fall in a band below its own), fewer labels than bands
 * (the last would be named `beyond`), a stat the engine does not compute (no value). Unlike
 * `faultsOf`, these hold for a rule whether it is enabled or not, as ticking it on would bring them.
 */
function misreportsOf(rule: z.output<typeof RuleFields>): Fault[] {
  const faults: Fault[] = [];
  const bounds = rule.bands?.bounds ?? [];
  for (let i = 1; i < bounds.length; i++)
    if (!(bounds[i] > bounds[i - 1]))
      faults.push({
        path: ['bands', 'bounds', i],
        message: `bounds go up, each above the one before: ${bounds[i]} is not above ${bounds[i - 1]}`,
      });
  const labels = rule.bands?.labels;
  if (labels && bounds.length > 0 && labels.length < bounds.length + 1)
    faults.push({
      path: ['bands', 'labels'],
      message: `${bounds.length} bounds make ${bounds.length + 1} bands, and each needs a label: give ${bounds.length + 1}, not ${labels.length}`,
    });
  // The engine takes a ratio as one before it looks at the source: only another stat rule reads it.
  const readsStat = rule.source === 'stat' && rule.aggregate !== 'ratio';
  if (readsStat && !(STAT_KEYS as readonly string[]).includes(rule.stat ?? ''))
    faults.push({
      path: ['stat'],
      message:
        rule.stat === undefined
          ? `a stat rule names the stat it reads: one of ${listed(STAT_KEYS)}`
          : `"${rule.stat}" is not a stat the engine computes: name one of ${listed(STAT_KEYS)}`,
    });
  return faults;
}

const RuleSchema = RuleFields.superRefine((rule, ctx) => {
  for (const { path, message } of [...faultsOf(rule), ...misreportsOf(rule)])
    ctx.addIssue({ code: 'custom', path, message });
});

/** A rule is named by its id, and a ratio reads only the last rule of one: no two may share one. */
const RulesSchema = z.array(RuleSchema).superRefine((rules, ctx) => {
  const first = new Map<string, number>();
  for (const [i, { id }] of rules.entries()) {
    const at = first.get(id);
    if (at === undefined) first.set(id, i);
    else
      ctx.addIssue({
        code: 'custom',
        path: [i, 'id'],
        message: `"${id}" is the id of rules[${at}] already: give each rule an id of its own`,
      });
  }
});

const GlobalsSchema = z.object({
  universe: z.enum(['no_space', 'with_space']).optional(),
  cross_word: z.enum(['reset', 'bridge']).optional(),
  skip_weights: z.array(z.number()).optional(),
  distance_model: z.enum(['euclid', 'squared', 'manhattan']).optional(),
  lsb_adjacent_u: z.number().optional(),
  lsb_semi_adjacent_u: z.number().optional(),
  top_items: z.number().int().optional(),
  space_per_word_in_keystrokes: z.boolean().optional(),
  /**
   * Whether the characters the layout cannot type count as keystrokes, in the percentages over
   * keystrokes and in Effort, as cyanophage counts every character of a word whether his layout has
   * it or not.
   */
  untyped_in_keystrokes: z.boolean().optional(),
});

/** A rule set as written: its shape alone, before what would make it fault or misreport is checked. */
const RuleSetShape = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  globals: GlobalsSchema.default({}),
  rules: z.array(RuleFields),
  score_enabled: z.boolean().optional(),
});

/**
 * A rule set the engine can analyze and report on as it says. The checks are refinements, so the
 * shape, and a JSON Schema made from it, are `RuleSetShape`'s.
 */
export const RuleSetSchema = RuleSetShape.extend({ rules: RulesSchema });

export function parseRuleSet(value: unknown): RuleSet {
  return RuleSetSchema.parse(value);
}

/** A fault of a rule set: where it is in the set, and what is wrong. */
export interface RuleSetFault {
  path: (string | number)[];
  message: string;
}

/** A rule set read from a document, or why it was refused. */
export type RuleSetRead =
  | { ok: true; ruleSet: RuleSet }
  | {
      ok: false;
      /** The shallowest faults, told in words. */
      error: string;
      /** Every fault, with where it is: what an editor lists. */
      faults?: RuleSetFault[];
      /**
       * The set as written, where it was refused for what it says and not for its shape: one to open
       * and fix, never to analyze.
       */
      written?: RuleSet;
    };

export function safeParseRuleSet(value: unknown): RuleSetRead {
  let r: ReturnType<typeof RuleSetSchema.safeParse>;
  try {
    r = RuleSetSchema.safeParse(value);
  } catch (e) {
    // Conditions nested deeper than the stack goes: as unreadable as a set with a fault, not a
    // crash. Most engines say so with a RangeError, Firefox with an InternalError.
    if (e instanceof RangeError || (e instanceof Error && e.name === 'InternalError'))
      return { ok: false, error: 'its conditions are nested too deeply to be read' };
    throw e;
  }
  if (r.success) return { ok: true, ruleSet: r.data };
  const faults = r.error.issues.map(({ path, message }) => ({
    path: path.filter((k) => typeof k !== 'symbol'),
    message,
  }));
  // The shape is read as deep as the set was, so this parse has the stack the first one had.
  const shape = RuleSetShape.safeParse(value);
  return {
    ok: false,
    error: tellIssues(r.error.issues),
    faults,
    ...(shape.success && { written: shape.data }),
  };
}

/** A saved rule set read, and the rules that were given an id of their own for it. */
export type SavedRuleSetRead = RuleSetRead & { renumbered?: RenumberedRule[] };

/**
 * Read a rule set that was saved. One saved before two rules of one id were refused may have them,
 * as the Composer once numbered its rules from 1 on every visit: each later one is given an id of
 * its own (`withOwnIds`). What else is wrong with the set is told as `safeParseRuleSet` tells it.
 */
export function readSavedRuleSet(value: unknown): SavedRuleSetRead {
  const read = safeParseRuleSet(value);
  if (read.ok || !read.written) return read;
  const { ruleSet, renumbered } = withOwnIds(read.written);
  return renumbered.length === 0 ? read : { ...safeParseRuleSet(ruleSet), renumbered };
}

/** Parse rule-set JSON text, filling anything the document omits from the Layouts Doc set. */
export function ruleSetFromJson(json: string): RuleSetRead {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (e) {
    return { ok: false, error: `invalid JSON: ${messageOf(e)}` };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'rule set must be an object' };
  }
  if (!Array.isArray((value as { rules?: unknown }).rules)) {
    return { ok: false, error: 'rule set needs a rules list' };
  }
  const parsed = safeParseRuleSet(value);
  if (!parsed.ok) return parsed;
  return { ok: true, ruleSet: { ...layoutsDoc(), ...parsed.ruleSet } };
}

export function ruleSetToJson(ruleSet: RuleSet): string {
  return JSON.stringify(ruleSet);
}
