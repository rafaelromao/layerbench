import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import { compileLayout } from '../layout/compile.js';
import { CLASSIC_LAYOUTS } from '../layouts/index.js';
import { simulate } from '../sim/resolver.js';
import { catalogRule } from './catalog.js';
import { evaluate } from './engine.js';
import { getPreset } from './presets.js';
import { readSavedRuleSet } from './serialize.js';
import type { Rule } from './types.js';

const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
const qwerty = CLASSIC_LAYOUTS.find((l) => l.id === 'qwerty');
if (!qwerty) throw new Error('Qwerty is a bundled layout');
const compiled = compileLayout(qwerty);
const sim = simulate(compiled, normalizeText(FIXTURE_EN, OPTS), OPTS);
const valuesOf = (rules: Rule[]) =>
  evaluate(sim.tables, compiled, { globals: {}, rules }).results.map((r) => r.value);

const preset = getPreset('layouts_doc');
const sfb = preset.rules.find((r) => r.id === 'sfb') as Rule;

/** Two rules as the Composer once made them on two visits, both `custom_1`, that count apart. */
const twice = (): Rule[] => [
  { ...sfb, id: 'custom_1', label: 'Same hand', where: { same_hand: true } },
  { ...sfb, id: 'custom_1', label: 'Same finger' },
];

describe('a saved rule set with two rules of one id', () => {
  it('is read with an id of its own for the second, which counts what it did', () => {
    const [first, second] = twice();
    const read = readSavedRuleSet({ name: 'Mine', rules: [...preset.rules, first, second] });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.ruleSet).toEqual({
      name: 'Mine',
      globals: {},
      rules: [...preset.rules, first, { ...second, id: 'custom_2' }],
    });
    const values = valuesOf(read.ruleSet.rules);
    expect(values).toEqual(valuesOf([...preset.rules, first, second]));
    expect(values.at(-1)).not.toBe(values.at(-2));
  });

  /** The ids a saved set of rules with these ids is read with, or why it is refused. */
  const idsRead = (ids: string[], more: object[] = []) => {
    const read = readSavedRuleSet({ rules: [...ids.map((id) => ({ id })), ...more] });
    return read.ok ? read.ruleSet.rules.slice(0, ids.length).map((r) => r.id) : read.error;
  };

  it('gives an id no other rule of the set has, before it or after', () => {
    expect(idsRead(['custom_1', 'custom_1', 'custom_2'])).toEqual([
      'custom_1',
      'custom_3',
      'custom_2',
    ]);
    expect(idsRead(['custom_1', 'custom_1', 'custom_1'])).toEqual([
      'custom_1',
      'custom_2',
      'custom_3',
    ]);
    expect(idsRead(['my-rule', 'my-rule'])).toEqual(['my-rule', 'my-rule_2']);
    // A number too long to count on from is part of the name.
    const long = `x_${'9'.repeat(30)}`;
    expect(idsRead([long, long])).toEqual([long, `${long}_2`]);
  });

  it('never gives the id of a built-in rule, which the app would read as that rule', () => {
    // One a built-in rule has, and the set has not.
    expect(catalogRule('layer_taps_per_100')).toBeDefined();
    expect(idsRead(['layer_taps_per_99', 'layer_taps_per_99'])).toEqual([
      'layer_taps_per_99',
      'layer_taps_per_101',
    ]);
  });

  it('never gives an id a ratio names, which would give the ratio another number', () => {
    for (const enabled of [true, false]) {
      // `custom_2` was removed since the ratio was written: the ratio has no number.
      const ratio = {
        id: 'q',
        enabled,
        aggregate: 'ratio',
        aggregate_opts: { numerator: 'other', denominator: 'custom_2' },
      };
      expect(idsRead(['custom_1', 'custom_1'], [ratio])).toEqual(['custom_1', 'custom_3']);
    }
  });
});
