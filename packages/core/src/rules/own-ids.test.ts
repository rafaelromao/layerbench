import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import { compileLayout } from '../layout/compile.js';
import { CLASSIC_LAYOUTS } from '../layouts/index.js';
import { simulate } from '../sim/resolver.js';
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
});
