import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { normalizeText } from '../corpus/normalize.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import type { DistanceModel } from '../geometry/distance.js';
import { FINGER_RANK, type Finger } from '../geometry/types.js';
import { compileLayout } from '../layout/compile.js';
import { CLASSIC_LAYOUTS } from '../layouts/index.js';
import { simulate } from '../sim/resolver.js';
import type { Attrs } from './attrs.js';
import { classifyBand } from './bands.js';
import { evaluate } from './engine.js';
import { compilePredicate } from './predicates.js';
import { getPreset, PRESET_IDS } from './presets.js';
import { parseRuleSet, RuleSetSchema, ruleSetFromJson, safeParseRuleSet } from './serialize.js';
import {
  DEFAULT_GLOBALS,
  type Globals,
  type PredicateLeaf,
  RULE_FAMILIES,
  type Rule,
  STAT_KEYS,
} from './types.js';

describe('what parsing a rule set gives', () => {
  it('gives each bundled preset back whole, from its JSON and from itself', () => {
    for (const id of PRESET_IDS) {
      const preset = getPreset(id);
      const json: unknown = JSON.parse(JSON.stringify(preset));
      expect(parseRuleSet(json), id).toStrictEqual(json);
      expect(parseRuleSet(preset), id).toEqual(preset);
    }
  });

  it('drops a key beside a combinator, and what a rule does not have', () => {
    const parsed = parseRuleSet({
      rules: [
        {
          id: 'r',
          where: { all: [{ same_hand: true }], hand: 'L' },
          threshold: 3,
        },
      ],
    });
    expect(parsed.rules).toStrictEqual([{ id: 'r', where: { all: [{ same_hand: true }] } }]);
  });

  it('reads a numeric condition as the first of its forms that fits', () => {
    const parsed = parseRuleSet({ rules: [{ id: 'r', where: { distance: { abs: 1, min: 2 } } }] });
    expect(parsed.rules[0].where).toStrictEqual({ distance: { abs: 1 } });
  });
});

/** The objects of a JSON Schema that have every one of `keys` among their properties. */
function objectsWith(schema: unknown, keys: string[]): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      const props = (node as { properties?: Record<string, unknown> }).properties;
      if (props && keys.every((k) => k in props)) found.push(props);
      Object.values(node).forEach(visit);
    }
  };
  visit(schema);
  return found;
}

describe('the conditions a rule set can name', () => {
  it('are the ones the engine reads, no more and no fewer', () => {
    // The schema's leaf, as a JSON Schema of it shows it: the one object with `at` beside `hand`.
    const schema = z.toJSONSchema(RuleSetSchema, {
      target: 'draft-2020-12',
      unrepresentable: 'any',
    });
    const leaves = objectsWith(schema, ['at', 'hand']);
    expect(leaves).toHaveLength(1);
    const named = Object.keys(leaves[0]).filter((k) => k !== 'at');
    // What `leaf()` in predicates.ts has a case for; any other name throws there.
    const source = readFileSync(new URL('./predicates.ts', import.meta.url), 'utf8');
    const body = source.slice(
      source.indexOf('function leaf('),
      source.indexOf('unknown predicate'),
    );
    const read = [...body.matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]);
    expect(read.length).toBeGreaterThan(30);
    expect(named.sort()).toEqual(read.sort());
  });

  it('measure distance in the models geometry has, every one of them', () => {
    // Checked by the type check: the schema's models and geometry's are the same.
    expectTypeOf<Globals['distance_model']>().toEqualTypeOf<DistanceModel>();
  });
});

describe('the family of a rule', () => {
  it('is one of the seven, in the order a view lists them, and no other', () => {
    expect(RULE_FAMILIES).toEqual([
      'bigram',
      'skipgram',
      'trigram',
      'usage',
      'effort',
      'layer',
      'other',
    ]);
    const read = (family: string) => safeParseRuleSet({ rules: [{ id: 'r', family }] });
    for (const family of RULE_FAMILIES) {
      const parsed = read(family);
      expect(parsed.ok && parsed.ruleSet.rules[0].family).toBe(family);
    }
    const refused = read('digram');
    expect(refused.ok ? '' : refused.error).toContain(
      'expected one of "bigram"|"skipgram"|"trigram"|"usage"|"effort"|"layer"|"other"',
    );
  });
});

describe('rule-set serialization', () => {
  it('drops globals the engine does not have, so a set that names them still loads', () => {
    const parsed = safeParseRuleSet({
      globals: {
        universe: 'with_space',
        normalization: 'percent_of_keystrokes',
        repeats_count_as_sfb: true,
      },
      rules: [],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.ruleSet.globals).toEqual({ universe: 'with_space' });
  });

  it('tells the 3 shallowest faults of a set wrong in many places, and how many more there are', () => {
    // A flag, wrong nearer the top than any rule, and read after them all.
    const rules = Array.from({ length: 30 }, () => ({}));
    const parsed = safeParseRuleSet({ rules, score_enabled: 'yes' });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('→ at score_enabled');
    expect(parsed.error).toContain('→ at rules[0].id');
    expect(parsed.error.match(/✖/g)).toHaveLength(3);
    expect(parsed.error).toMatch(/\n… and 28 more$/);
  });

  it('keeps whether a set counts what the layout cannot type, through JSON and back', () => {
    const parsed = safeParseRuleSet({ globals: { untyped_in_keystrokes: true }, rules: [] });
    expect(parsed.ok && parsed.ruleSet.globals.untyped_in_keystrokes).toBe(true);
    const back = ruleSetFromJson(
      JSON.stringify({ globals: { untyped_in_keystrokes: true }, rules: [] }),
    );
    expect(back.ok && back.ruleSet.globals.untyped_in_keystrokes).toBe(true);
  });

  it('rejects a predicate outside the vocabulary rather than matching everything', () => {
    const of = (where: unknown) => ruleSetFromJson(JSON.stringify({ rules: [{ id: 'r', where }] }));
    const bare = of({ min_run: 3 });
    expect(bare.ok).toBe(false);
    if (!bare.ok) expect(bare.error).toContain('Unrecognized key: "min_run"');
    // Inside a combinator, zod names only the rule's `where`, not the key.
    expect(of({ all: [{ same_hand: true }, { min_run: 3 }] }).ok).toBe(false);
  });
});

describe('a rule set the engine cannot analyze', () => {
  const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
  const qwerty = CLASSIC_LAYOUTS.find((l) => l.id === 'qwerty');
  if (!qwerty) throw new Error('Qwerty is a bundled layout');
  const compiled = compileLayout(qwerty);
  const sim = simulate(compiled, normalizeText(FIXTURE_EN, OPTS), OPTS);

  /** Whether analysis throws on a set of this one rule, handed to the engine as written. */
  const throwsOn = (rule: object): boolean => {
    try {
      evaluate(sim.tables, compiled, { globals: {}, rules: [rule as Rule] });
      return false;
    } catch {
      return true;
    }
  };
  const refuses = (rule: object): boolean => !safeParseRuleSet({ rules: [rule] }).ok;
  /** The rules of `rules` that are refused and analyze, or are taken and throw. */
  const misjudged = (rules: object[]) =>
    rules
      .map((rule) => ({ rule, throws: throwsOn(rule), refused: refuses(rule) }))
      .filter((r) => r.throws !== r.refused);

  it('is refused for a skip the press log counts no pairs for, and only then', () => {
    const skips: (number | number[])[] = [
      -1,
      0,
      1,
      2,
      3,
      4,
      5,
      [],
      [0],
      [-1],
      [1],
      [1, 2, 3],
      [3, 1],
      [1, 4],
    ];
    const rules: object[] = [
      ...skips.map((skip) => ({ id: 'r', ngram: { n: 2, skip } })),
      // Where it is not read: single keys and trigrams, and rules not counted over n-grams.
      { id: 'r', ngram: { n: 1, skip: 4 } },
      { id: 'r', ngram: { n: 3, skip: 4 } },
      { id: 'r', enabled: false, ngram: { n: 2, skip: 4 } },
      { id: 'r', aggregate: 'ratio', ngram: { n: 2, skip: 4 } },
      ...['run', 'word', 'stat', 'travel'].map((source) => ({
        id: 'r',
        source,
        // A stat rule names a stat the engine computes, or is refused for that (#376).
        ...(source === 'stat' && { stat: 'keystrokes' }),
        ngram: { n: 2, skip: 4 },
      })),
    ];
    // 4, 5, [0], [-1] and [1, 4] throw.
    expect(rules.filter(throwsOn)).toHaveLength(5);
    expect(misjudged(rules)).toEqual([]);
  });

  it('names the skip it cannot count, and the ones it can', () => {
    const scalar = safeParseRuleSet({ rules: [{ id: 'r', ngram: { n: 2, skip: 4 } }] });
    expect(scalar.ok).toBe(false);
    if (!scalar.ok) {
      expect(scalar.error).toContain('→ at rules[0].ngram.skip');
      expect(scalar.error).toContain('1, 2 or 3');
    }
    const listed = safeParseRuleSet({
      rules: [{ id: 'q' }, { id: 'r', ngram: { n: 2, skip: [1, 4] } }],
    });
    expect(listed.ok).toBe(false);
    if (!listed.ok) expect(listed.error).toContain('→ at rules[1].ngram.skip[1]');
  });

  it('is refused for a key past its n-grams, read through `where`, and not where the rule is skipped', () => {
    const where = { at: [2], hand: 'L' };
    const rules: object[] = [
      { id: 'r', ngram: { n: 2 }, where },
      { id: 'r', ngram: { n: 2 }, aggregate_opts: { of: where } },
      { id: 'r', ngram: { n: 3 }, where },
      { id: 'r', enabled: false, ngram: { n: 2 }, where },
      { id: 'r', aggregate: 'ratio', ngram: { n: 2 }, where },
      { id: 'r', source: 'run', ngram: { n: 2 }, where },
      // No table to read: a list of no gaps counts no pairs.
      { id: 'r', ngram: { n: 2, skip: [] }, where },
    ];
    expect(rules.filter(throwsOn)).toHaveLength(2);
    expect(misjudged(rules)).toEqual([]);
  });

  it('names the key past its n-grams, wherever the condition is', () => {
    const told = (rule: object) => {
      const parsed = safeParseRuleSet({ rules: [rule] });
      return parsed.ok ? '' : parsed.error;
    };
    expect(told({ id: 'r', where: { at: [2], hand: 'L' } })).toContain('→ at rules[0].where.at[0]');
    expect(told({ id: 'r', aggregate_opts: { of: { at: [-1], hand: 'L' } } })).toContain(
      '→ at rules[0].aggregate_opts.of.at[0]',
    );
    expect(
      told({ id: 'r', where: { all: [{ same_hand: true }, { at: [0, 2], same_hand: true }] } }),
    ).toContain('→ at rules[0].where.all[1].at[1]');
    expect(told({ id: 'r', ngram: { n: 3 }, where: { at: [3], hand: 'L' } })).toContain(
      'keys 0 to 2',
    );
  });

  it('is refused for a global no number is read from, and not where the rule is skipped', () => {
    const where = { rank_delta: '$global.nope' };
    const rules: object[] = [
      { id: 'r', ngram: { n: 2 }, where },
      { id: 'r', ngram: { n: 3 }, aggregate_opts: { of: where } },
      // Read over pairs only: single keys have none.
      { id: 'r', ngram: { n: 1 }, where },
      { id: 'r', enabled: false, ngram: { n: 2 }, where },
      { id: 'r', aggregate: 'ratio', ngram: { n: 2 }, where },
      { id: 'r', source: 'run', ngram: { n: 2 }, where },
      { id: 'r', ngram: { n: 2, skip: [] }, where },
      // Compared with, inside a condition, a global that is not there matches nothing.
      { id: 'r', ngram: { n: 2 }, where: { rank_delta: { max: '$global.nope' } } },
    ];
    expect(rules.filter(throwsOn)).toHaveLength(2);
    expect(misjudged(rules)).toEqual([]);
  });

  it('names the global, and the ones a condition can read', () => {
    const numeric = safeParseRuleSet({
      rules: [{ id: 'r', where: { x_distance: '$global.nope' } }],
    });
    expect(numeric.ok).toBe(false);
    if (!numeric.ok) {
      expect(numeric.error).toContain('→ at rules[0].where.x_distance');
      expect(numeric.error).toContain('lsb_adjacent_u, lsb_semi_adjacent_u or top_items');
    }
    const pattern = safeParseRuleSet({
      rules: [{ id: 'r', where: { any: [{ hand_pattern: '$global.top_items' }] } }],
    });
    expect(pattern.ok).toBe(false);
    if (!pattern.ok) {
      expect(pattern.error).toContain('→ at rules[0].where.any[0].hand_pattern');
      expect(pattern.error).toContain('universe, cross_word or distance_model');
    }
  });
});

describe('a rule set that would misreport', () => {
  const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
  const qwerty = CLASSIC_LAYOUTS.find((l) => l.id === 'qwerty');
  if (!qwerty) throw new Error('Qwerty is a bundled layout');
  const compiled = compileLayout(qwerty);
  const sim = simulate(compiled, normalizeText(FIXTURE_EN, OPTS), OPTS);
  /** What the engine makes of a set of these rules, handed to it as written. */
  const evaluated = (rules: object[]) =>
    evaluate(sim.tables, compiled, { globals: {}, rules: rules as Rule[] }).results;
  /** Why a set of these rules is refused, or '' if it is taken. */
  const told = (rules: object[]) => {
    const parsed = safeParseRuleSet({ rules });
    return parsed.ok ? '' : parsed.error;
  };
  const sfb = getPreset('layouts_doc').rules.find((r) => r.id === 'sfb');
  if (!sfb) throw new Error('the Layouts Doc set has SFB');

  it('is refused for bounds that do not ascend, which grade a value in the wrong band', () => {
    // 4 is past 3 and 1, and yet in the best band of these: the first bound it does not exceed.
    expect(classifyBand(4, { bounds: [5, 3, 1] })).toMatchObject({ index: 0, quality: 'good' });

    const error = told([{ id: 'r', bands: { bounds: [5, 3, 1] } }]);
    expect(error).toContain('→ at rules[0].bands.bounds[1]');
    expect(error).toContain('3 is not above 5');
    // Equal bounds make a band nothing falls in.
    expect(told([{ id: 'r', bands: { bounds: [1, 1, 2] } }])).toContain(
      '→ at rules[0].bands.bounds[1]',
    );
    // A disabled rule too: ticked on, it would grade so.
    expect(told([{ id: 'r', enabled: false, bands: { bounds: [2, 1] } }])).toContain(
      '→ at rules[0].bands.bounds[1]',
    );
    for (const bands of [{ bounds: [1, 2, 3] }, { bounds: [] }, null])
      expect(told([{ id: 'r', bands }]), JSON.stringify(bands)).toBe('');
  });

  it('is refused for fewer labels than bands, which names a band `beyond` them', () => {
    // Two bounds make three bands, and the third has no label.
    expect(classifyBand(9, { bounds: [1, 2], labels: ['even', 'leans'] }).label).toBe('beyond');

    const error = told([{ id: 'r', bands: { bounds: [1, 2], labels: ['even', 'leans'] } }]);
    expect(error).toContain('→ at rules[0].bands.labels');
    expect(error).toContain('2 bounds make 3 bands');
    expect(told([{ id: 'r', bands: { bounds: [1], labels: [] } }])).toContain(
      '→ at rules[0].bands.labels',
    );
    // A label for each band, or more, as the bands field keeps when bounds are taken away; and no
    // bounds, no bands to name.
    for (const labels of [
      ['even', 'leans', 'heavy'],
      ['even', 'leans', 'heavy', 'more'],
    ])
      expect(told([{ id: 'r', bands: { bounds: [1, 2], labels } }])).toBe('');
    expect(told([{ id: 'r', bands: { bounds: [], labels: ['x'] } }])).toBe('');
  });

  it('is refused for a stat the engine does not compute, which reads as no value', () => {
    expect(evaluated([{ id: 'r', source: 'stat', stat: 'nope' }])[0].value).toBeNull();

    const error = told([{ id: 'r', source: 'stat', stat: 'nope' }]);
    expect(error).toContain('→ at rules[0].stat');
    expect(error).toContain('"nope"');
    expect(error).toContain('layer_taps_per_100');
    // A stat rule with no stat reads as no value the same way.
    expect(evaluated([{ id: 'r', source: 'stat' }])[0].value).toBeNull();
    expect(told([{ id: 'r', source: 'stat' }])).toContain('→ at rules[0].stat');
    expect(told([{ id: 'r', source: 'stat', enabled: false, stat: 'nope' }])).toContain(
      '→ at rules[0].stat',
    );
    // Only a stat rule reads it, and not one that is a ratio, which the engine takes as a ratio.
    expect(told([{ id: 'r', source: 'ngram', stat: 'nope' }])).toBe('');
    expect(told([{ id: 'r', source: 'stat', aggregate: 'ratio', stat: 'nope' }])).toBe('');
  });

  it('knows every stat the engine computes, and no other', () => {
    for (const stat of STAT_KEYS) {
      expect(evaluated([{ id: 'r', source: 'stat', stat }])[0].value, stat).not.toBeNull();
      expect(told([{ id: 'r', source: 'stat', stat }]), stat).toBe('');
    }
    // What `evalStat` in engine.ts has a case for; any other name reads as no value there.
    const source = readFileSync(new URL('./engine.ts', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('function evalStat('));
    const computed = [...body.slice(0, body.indexOf('default:')).matchAll(/case '([a-z_0-9]+)':/g)];
    expect(computed.map((m) => m[1]).sort()).toEqual([...STAT_KEYS].sort());
  });

  it('is refused for two rules of one id, which a ratio cannot tell apart', () => {
    // A ratio of `x` takes the last rule of that id: here SFB over SFB, not the first `x` over it.
    const [first, second, , q] = evaluated([
      { ...sfb, id: 'x', where: { same_hand: true } },
      { ...sfb, id: 'x' },
      { ...sfb, id: 'd' },
      { id: 'q', aggregate: 'ratio', aggregate_opts: { numerator: 'x', denominator: 'd' } },
    ]);
    expect(first.value).toBeGreaterThan(second.value as number);
    expect(q.value).toBe(1);

    const error = told([{ id: 'x' }, { id: 'y' }, { id: 'x' }]);
    expect(error).toContain('→ at rules[2].id');
    expect(error).toContain('rules[0]');
    expect(told([{ id: 'x' }, { id: 'y' }])).toBe('');
  });
});

describe('a rule set refused for what it says', () => {
  it('keeps the set as written, and every fault with where it is, so it can be fixed', () => {
    const sets = {
      bounds: { rules: [{ id: 'r', bands: { bounds: [2, 1] } }] },
      labels: { rules: [{ id: 'r', bands: { bounds: [1, 2], labels: ['a'] } }] },
      stat: { rules: [{ id: 'r', source: 'stat', stat: 'nope' }] },
      ids: { rules: [{ id: 'r' }, { id: 'r' }] },
      // One the engine would throw on (#352).
      skip: { rules: [{ id: 'r', ngram: { n: 2, skip: 4 } }] },
    };
    for (const [name, set] of Object.entries(sets)) {
      const parsed = safeParseRuleSet(set);
      expect(parsed.ok, name).toBe(false);
      if (parsed.ok) continue;
      expect(parsed.written, name).toStrictEqual({ globals: {}, ...set });
      expect(parsed.faults, name).toHaveLength(1);
    }
    const refused = safeParseRuleSet(sets.bounds);
    expect(!refused.ok && refused.faults).toEqual([
      { path: ['rules', 0, 'bands', 'bounds', 1], message: expect.stringContaining('1 is not') },
    ]);
  });

  it('names every fault for the editor, not only the few its message tells', () => {
    const rules = Array.from({ length: 6 }, (_, i) => ({
      id: `r${i}`,
      bands: { bounds: [2, 1] },
    }));
    const parsed = safeParseRuleSet({ rules });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toMatch(/… and 3 more$/);
    expect(parsed.faults?.map((f) => f.path)).toEqual(
      rules.map((_, i) => ['rules', i, 'bands', 'bounds', 1]),
    );
  });

  it('keeps nothing as written of a set whose shape is wrong', () => {
    const parsed = safeParseRuleSet({ rules: [{ id: 3 }, { id: 'r', bands: { bounds: [2, 1] } }] });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.written).toBeUndefined();
    expect(parsed.faults?.map((f) => f.path)).toContainEqual(['rules', 0, 'id']);
  });
});

/** A key as the engine sees it, on the left index finger unless told otherwise. */
let nextId = 0;
function key(over: Partial<Attrs> = {}): Attrs {
  const finger: Finger = over.finger ?? 'LI';
  nextId++;
  return {
    id: nextId,
    pos: nextId,
    layer: 0,
    key_kind: 'alpha',
    output: 'letter',
    label: 'a',
    reaches: null,
    hand: finger[0] === 'L' ? 'L' : 'R',
    fingers: [finger],
    finger,
    rank: FINGER_RANK[finger],
    x: 0,
    y: 0,
    row: 1,
    col: 1,
    thumb: false,
    home: false,
    inner: false,
    members: [nextId],
    ...over,
  };
}

/**
 * Keys of every kind a condition tells apart: a home key and the one above it, an inner key of the
 * other hand, a thumb, a key on another layer, and a chord of both hands.
 */
const KEYS: Attrs[] = [
  key({ finger: 'LI', home: true, x: 3, y: 1, col: 4 }),
  key({ finger: 'LM', x: 2, y: 2, row: 0, col: 3 }),
  key({ finger: 'RI', inner: true, x: 6, y: 2, row: 2, col: 6 }),
  key({ finger: 'LT', thumb: true, key_kind: 'space', x: 4, y: 3, row: 3, col: 5 }),
  key({ finger: 'RP', layer: 1, key_kind: 'shift', x: 10, y: 1, col: 10 }),
  key({
    hand: 'both',
    fingers: ['LI', 'RI'],
    finger: null,
    rank: 3,
    key_kind: 'combo',
    members: [90, 91],
  }),
];

/** Every n-gram of `n` keys from `KEYS`. */
function ngramsOf(n: number): Attrs[][] {
  let out: Attrs[][] = [[]];
  for (let i = 0; i < n; i++) out = out.flatMap((ng) => KEYS.map((k) => [...ng, k]));
  return out;
}

/** Whether the engine's predicate throws on some n-gram of `n` keys. */
function predicateThrows(pred: object, n: number): boolean {
  const match = compilePredicate(pred as PredicateLeaf, { globals: DEFAULT_GLOBALS, params: {} });
  return ngramsOf(n).some((ng) => {
    try {
      match(ng);
      return false;
    } catch {
      return true;
    }
  });
}

/**
 * Values for each condition, among which some key, or pair of keys, of `KEYS` meets one and some
 * does not: and for a pair, a value a key meets with itself, so that `at: [0, 0, …]` reads past it.
 */
const SAMPLES: Record<Exclude<keyof PredicateLeaf, 'at'>, unknown[]> = {
  hand: ['L'],
  finger: ['LI'],
  includes_finger: ['LI'],
  finger_name: ['index'],
  includes_finger_name: ['index'],
  finger_name_pair: [
    ['index', 'middle'],
    ['index', 'index'],
  ],
  row: [1],
  col: [4],
  layer: [0],
  any_layer: [0],
  key_kind: ['alpha'],
  any_key_kind: ['alpha'],
  is_thumb: [false],
  trigram_key: [true],
  any_thumb: [false],
  is_home: [true],
  is_inner: [false],
  any_inner: [false],
  is_chord: [false],
  same_hand: [true],
  same_finger: [true, false],
  same_key: [true, false],
  adjacent_fingers: [true, false],
  rank_delta: [0],
  row_delta: [0, 1],
  col_delta: [0],
  x_distance: [{ max: 2 }],
  y_distance: [{ max: 1 }],
  distance: [{ max: 2 }],
  direction: ['inward', 'same'],
  hand_pattern: ['aa'],
  monotone: [true],
  changes_direction: [true],
  distinct_fingers: [true],
  finger_height_preference: ['violated'],
};

describe('a condition the engine cannot read', () => {
  const refuses = (rule: object): boolean => !safeParseRuleSet({ rules: [rule] }).ok;

  it('is refused for a key its n-grams lack, exactly where the engine reads that key', () => {
    const misjudged: string[] = [];
    const unreached: string[] = [];
    let refused = 0;
    for (const n of [1, 2, 3]) {
      const places = [...new Set([-1, 0, n - 1, n])];
      const selections: (number[] | undefined)[] = [
        undefined,
        ...places.map((i) => [i]),
        ...places.flatMap((i) => places.map((j) => [i, j])),
        [0, n - 1, n],
      ];
      for (const [name, values] of Object.entries(SAMPLES)) {
        for (const at of selections) {
          const leaves = values.map((value) => (at ? { at, [name]: value } : { [name]: value }));
          // Whether the engine throws for some value of the condition: the check sees no values.
          const throws = leaves.some((leaf) => predicateThrows(leaf, n));
          const told = leaves.flatMap((leaf) => [
            refuses({ id: 'r', ngram: { n }, where: leaf }),
            refuses({ id: 'r', ngram: { n }, aggregate_opts: { of: leaf } }),
          ]);
          const said = `n=${n} at=${JSON.stringify(at)} ${name}: throws ${throws}, refused ${told}`;
          if (told[0]) refused++;
          // No key is higher than itself, so a pair of a key with itself never breaks a height
          // preference, and the pair after it is never read: refused all the same.
          if (name === 'finger_height_preference' && at && at.length > 2 && at[0] === at[1])
            unreached.push(said);
          else if (told.some((t) => t !== throws)) misjudged.push(said);
        }
      }
    }
    expect(refused).toBeGreaterThan(500);
    expect(misjudged).toEqual([]);
    expect(unreached).toEqual([
      'n=1 at=[0,0,1] finger_height_preference: throws false, refused true,true',
    ]);
  });

  it('is refused for a global the engine cannot read, exactly where it reads it', () => {
    const names = [...Object.keys(DEFAULT_GLOBALS), 'nope', 'constructor', '__proto__'];
    const numeric = [
      'rank_delta',
      'row_delta',
      'col_delta',
      'x_distance',
      'y_distance',
      'distance',
    ];
    const misjudged: string[] = [];
    let refused = 0;
    for (const n of [1, 2, 3]) {
      for (const at of [undefined, [0], [0, 0]]) {
        for (const name of [...numeric, 'hand_pattern']) {
          for (const global of names) {
            const ref = `$global.${global}`;
            for (const value of name === 'hand_pattern' ? [ref] : [ref, { max: ref }]) {
              const leaf = at ? { at, [name]: value } : { [name]: value };
              const throws = predicateThrows(leaf, n);
              const inWhere = refuses({ id: 'r', ngram: { n }, where: leaf });
              const inOf = refuses({ id: 'r', ngram: { n }, aggregate_opts: { of: leaf } });
              if (inWhere) refused++;
              if (inWhere !== throws || inOf !== throws)
                misjudged.push(
                  `n=${n} ${JSON.stringify(leaf)}: throws ${throws}, refused ${inWhere} ${inOf}`,
                );
            }
          }
        }
      }
    }
    expect(refused).toBeGreaterThan(100);
    expect(misjudged).toEqual([]);
  });
});

describe('a rule set nested too deeply', () => {
  /**
   * The JSON of a set whose one condition is `depth` combinators deep. It is written out, and read
   * with `JSON.parse`, which does not recurse: `JSON.stringify` does on Node 22, as `structuredClone`
   * does everywhere, and would give out on the way in, before the parse under test.
   */
  const nested = (depth: number) =>
    `{"rules":[{"id":"r","where":${'{"all":['.repeat(depth)}{"same_hand":true}${']}'.repeat(depth)}}]}`;

  it('is not readable, as a set with a fault is, rather than a crash, whatever the stack', () => {
    // Deeper than any stack gives the parse room for, many times over.
    const deep = nested(100_000);
    expect(safeParseRuleSet(JSON.parse(deep))).toEqual({
      ok: false,
      error: expect.stringContaining('nested too deeply'),
    });
    expect(ruleSetFromJson(deep)).toEqual({
      ok: false,
      error: expect.stringContaining('nested too deeply'),
    });
    expect(safeParseRuleSet(JSON.parse(nested(50))).ok).toBe(true);
  });
});
