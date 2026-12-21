import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { DistanceModel } from '../geometry/distance.js';
import { getPreset, PRESET_IDS } from './presets.js';
import { parseRuleSet, ruleSetFromJson, ruleSetJsonSchema, safeParseRuleSet } from './serialize.js';
import type { Globals } from './types.js';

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
    // The schema's leaf, as its JSON Schema publishes it: the one object with `at` beside `hand`.
    const leaves = objectsWith(ruleSetJsonSchema(), ['at', 'hand']);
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
