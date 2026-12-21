import { z } from 'zod';
import { tellIssues } from '../layout/issues.js';
import { SHAPES } from '../presses/press-log.js';
import { layoutsDoc } from './presets.js';
import type { RuleSet } from './types.js';

/**
 * Rule sets are stored as JSON with the same snake_case keys and enum values used in memory, so
 * serialization is validation plus `JSON.parse`, with no key mapping. The schema is also where the
 * rule-set types come from (`types.ts`): what parsing a document gives is what the engine is typed to
 * take, so the two cannot drift apart.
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

const RuleFields = z.object({
  id: z.string(),
  label: z.string().optional(),
  description: z.string().optional(),
  family: z.enum(['bigram', 'skipgram', 'trigram', 'usage', 'effort', 'layer', 'other']).optional(),
  enabled: z.boolean().optional(),
  source: z.enum(['ngram', 'run', 'word', 'stat', 'travel']).optional(),
  ngram: z
    .object({
      n: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      skip: z.union([z.number().int(), z.array(z.number().int())]).optional(),
    })
    .optional(),
  where: PredicateSchema.nullable().optional(),
  weight: z
    .object({
      adjacent_fingers: z.number().optional(),
      non_adjacent_fingers: z.number().optional(),
      default: z.number().optional(),
    })
    .nullable()
    .optional(),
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
    })
    .optional(),
  scale: z.number().optional(),
  bands: BandsSchema.nullable().optional(),
  score: z.object({ weight: z.number() }).optional(),
  unit: z.enum(['percent', 'ratio', 'distance', 'length', 'per100', 'effort', 'count']).optional(),
  // Any name: one the engine does not compute (`StatKey`) reads as no value.
  stat: z.string().optional(),
  travel_mode: z.enum(['continuous', 'reset_at_word']).optional(),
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

/**
 * What the engine would throw on when it analyzed the rule, where it is in the rule. The engine reads
 * a rule's `ngram` only when it counts the rule over n-grams: enabled, not a ratio, of the source
 * `ngram` (`evaluate`, `evaluateFocus`). Only what throws is a fault here: a rule that analyzes and
 * misreports is read as it is.
 */
function faultsOf(rule: z.output<typeof RuleFields>): Fault[] {
  if (rule.enabled === false || rule.aggregate === 'ratio' || (rule.source ?? 'ngram') !== 'ngram')
    return [];
  const faults: Fault[] = [];
  const n = rule.ngram?.n ?? 2;
  const skip = rule.ngram?.skip ?? 0;
  // Pairs are read from the table of a gap: one above 0, or each one listed. Up to 0, adjacent pairs.
  const gap = (k: number, path: (string | number)[]) => {
    if (!SKIPS.includes(k))
      faults.push({ path, message: `a skipgram skips ${listed(SKIPS)} keys, not ${k}` });
  };
  if (n === 2) {
    if (Array.isArray(skip)) for (const [i, k] of skip.entries()) gap(k, ['ngram', 'skip', i]);
    else if (skip > 0) gap(skip, ['ngram', 'skip']);
  }
  return faults;
}

const RuleSchema = RuleFields.superRefine((rule, ctx) => {
  for (const { path, message } of faultsOf(rule)) ctx.addIssue({ code: 'custom', path, message });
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

export const RuleSetSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  globals: GlobalsSchema.default({}),
  rules: z.array(RuleSchema),
  score_enabled: z.boolean().optional(),
});

export function parseRuleSet(value: unknown): RuleSet {
  return RuleSetSchema.parse(value);
}

export function safeParseRuleSet(
  value: unknown,
): { ok: true; ruleSet: RuleSet } | { ok: false; error: string } {
  const r = RuleSetSchema.safeParse(value);
  if (r.success) return { ok: true, ruleSet: r.data };
  return { ok: false, error: tellIssues(r.error.issues) };
}

/** Parse rule-set JSON text, filling anything the document omits from the Layouts Doc set. */
export function ruleSetFromJson(
  json: string,
): { ok: true; ruleSet: RuleSet } | { ok: false; error: string } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (e) {
    return { ok: false, error: `invalid JSON: ${e instanceof Error ? e.message : String(e)}` };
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

/** JSON Schema for editors and validation tooling. */
export function ruleSetJsonSchema(): unknown {
  return z.toJSONSchema(RuleSetSchema, { target: 'draft-2020-12', unrepresentable: 'any' });
}
