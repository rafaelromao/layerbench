import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import { compileLayout } from '../layout/compile.js';
import { CLASSIC_LAYOUTS } from '../layouts/index.js';
import { simulate } from '../sim/resolver.js';
import { catalogRule } from './catalog.js';
import { evaluate } from './engine.js';
import { getPreset } from './presets.js';
import { readSavedRuleSet, safeParseRuleSet } from './serialize.js';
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

  it('gives a label that was only the id the new one, and keeps any other', () => {
    const read = readSavedRuleSet({
      rules: [
        { id: 'custom_1', label: 'custom_1' },
        { id: 'custom_1', label: 'custom_1' },
        { id: 'custom_1', label: 'Same finger' },
        { id: 'custom_1' },
      ],
    });
    expect(read.ok && read.ruleSet.rules).toEqual([
      { id: 'custom_1', label: 'custom_1' },
      { id: 'custom_2', label: 'custom_2' },
      { id: 'custom_3', label: 'Same finger' },
      { id: 'custom_4' },
    ]);
    // Told by what the rule is called, where that says more than its id.
    expect(read.renumbered).toEqual([
      { from: 'custom_1', to: 'custom_2' },
      { from: 'custom_1', to: 'custom_3', label: 'Same finger' },
      { from: 'custom_1', to: 'custom_4' },
    ]);
  });

  it('is still refused for two of an id a number is read by, as it is when imported', () => {
    const ratio = (enabled: boolean, parts: object) => ({
      id: 'q',
      enabled,
      aggregate: 'ratio',
      aggregate_opts: parts,
    });
    const sets = [
      [{ id: 'sfb' }, { id: 'sfb' }],
      [{ id: 'x' }, { id: 'x' }, ratio(true, { numerator: 'x', denominator: 'd' })],
      // Off, it can be ticked on.
      [{ id: 'x' }, { id: 'x' }, ratio(false, { numerator: 'd', denominator: 'x' })],
      // A part it does not give is read as the rule of no name.
      [{ id: '' }, { id: '' }, ratio(true, { denominator: 'd' })],
      [{ id: '' }, { id: '' }, ratio(true, { numerator: 'd' })],
    ];
    for (const rules of sets) {
      const read = readSavedRuleSet({ rules });
      expect(read.ok).toBe(false);
      expect(read).toEqual(safeParseRuleSet({ rules }));
    }
  });

  it('tells only what is left to fix, on the rules as they are numbered', () => {
    const read = readSavedRuleSet({
      rules: [
        { id: 'custom_1' },
        { id: 'sfb' },
        { id: 'custom_1', bands: { bounds: [2, 1] } },
        { id: 'sfb' },
      ],
    });
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.faults?.map((f) => f.path)).toEqual([
      ['rules', 2, 'bands', 'bounds', 1],
      ['rules', 3, 'id'],
    ]);
    expect(read.written?.rules.map((r) => r.id)).toEqual(['custom_1', 'sfb', 'custom_2', 'sfb']);
    expect(read.renumbered).toEqual([{ from: 'custom_1', to: 'custom_2' }]);
  });

  it('is unreadable when it is not of the shape of a rule set, whatever its ids', () => {
    const rules = [{ id: 'r' }, { id: 'r', family: 'nope' }];
    const read = readSavedRuleSet({ rules });
    expect(read).toEqual(safeParseRuleSet({ rules }));
    expect(read).not.toHaveProperty('written');
    expect(read).not.toHaveProperty('renumbered');
  });
});
