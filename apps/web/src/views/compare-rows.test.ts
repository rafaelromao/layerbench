import {
  analyze,
  bundledLayout,
  getPreset,
  type Layout,
  type RuleResult,
  readSavedRuleSet,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { compareRows } from './compare-rows.js';

function result(id: string, value: number | null, withBand = true): RuleResult {
  return {
    id,
    label: id,
    family: 'bigram',
    value,
    unit: 'percent',
    band: withBand
      ? { index: 1, label: 'low', quality: 'good', goodness: 0.8 }
      : { index: null, label: null, quality: 'neutral' },
    items: [],
    per_finger: {},
    per_key: {},
    per_layer_key: {},
    key_scale: null,
    per_hand: {},
    breakdown: {},
    note: null,
    enabled: true,
    score_weight: 0,
    normalized: null,
  };
}

describe('comparing two reports', () => {
  it('reports the delta from A to B', () => {
    const rows = compareRows([result('sfb', 2)], [result('sfb', 1.5)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].delta).toBeCloseTo(-0.5, 10);
  });

  it('knows which direction is an improvement', () => {
    // Fewer same-finger bigrams is better.
    expect(compareRows([result('sfb', 2)], [result('sfb', 1)])[0].winner).toBe('b');
    expect(compareRows([result('sfb', 1)], [result('sfb', 2)])[0].winner).toBe('a');
    // More alternation is better.
    expect(compareRows([result('alternation', 30)], [result('alternation', 35)])[0].winner).toBe(
      'b',
    );
    expect(compareRows([result('alternation', 35)], [result('alternation', 30)])[0].winner).toBe(
      'a',
    );
  });

  it('counts more one-hand rolls as better', () => {
    expect(compareRows([result('onehand', 1.9)], [result('onehand', 2.6)])[0].winner).toBe('b');
    expect(compareRows([result('onehand', 2.6)], [result('onehand', 1.9)])[0].winner).toBe('a');
  });

  it('judges unbanded metrics by the same direction rule', () => {
    // Read from the presence of a band, direction would crown the wrong side here.
    const rows = compareRows(
      [result('sfb_distance', 3, false)],
      [result('sfb_distance', 2, false)],
    );
    expect(rows[0].winner).toBe('b');
  });

  it('gives the difference and names neither side the better where one is not rated', () => {
    const [row] = compareRows([result('sfb', 2)], [result('sfb', 1)], false);
    expect(row).toMatchObject({ delta: -1, winner: 'tie' });
  });

  it('calls an immaterial difference a tie', () => {
    expect(compareRows([result('sfb', 1)], [result('sfb', 1)])[0].winner).toBe('tie');
    expect(compareRows([result('sfb', 1)], [result('sfb', 1 + 1e-12)])[0].winner).toBe('tie');
  });

  it('keeps a metric the other side lacks, with no delta', () => {
    const rows = compareRows([result('sfb', 2)], []);
    expect(rows[0].b).toBeUndefined();
    expect(rows[0].delta).toBeNull();
    expect(rows[0].winner).toBe('tie');
  });

  it('skips metrics without a numeric value', () => {
    expect(compareRows([result('sfb', null)], [result('sfb', 1)])).toEqual([]);
  });

  it('pairs each of two rules saved with one id with itself on the other layout', () => {
    const sfb = getPreset('layouts_doc').rules.find((r) => r.id === 'sfb');
    const read = readSavedRuleSet({
      rules: [
        { ...sfb, id: 'custom_1', where: { same_hand: true } },
        { ...sfb, id: 'custom_1' },
      ],
    });
    if (!read.ok) throw new Error(read.error);
    const { ruleSet } = read;
    const [a, b] = ['qwerty', 'romak'].map(
      (id) =>
        analyze(bundledLayout(id) as Layout, 'the quick brown fox jumps over the lazy dog', {
          ruleSet,
        }).results,
    );
    // The two count apart on the second layout, so either's number in the other's row would show.
    expect(b[0].value).not.toBe(b[1].value);
    expect(compareRows(a, b).map((row) => row.b?.value)).toEqual(b.map((r) => r.value));
  });
});
