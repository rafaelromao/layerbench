import {
  analyze,
  cyanophage,
  layoutsDoc,
  normalizeText,
  type RuleResult,
  type RuleSet,
  ratingOf,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { formatValue, RATING_NAMES } from '../components/format.js';
import { SUMMARY_IDS } from '../components/Metrics.js';
import { qwertyAsWritten } from '../test/qwerty.js';
import { summaryCells } from './summary.js';

/** A rule's result with only what the Summary reads. */
function result(
  id: string,
  value: number | null,
  unit: RuleResult['unit'],
  band: Partial<RuleResult['band']> = {},
  label = id,
): RuleResult {
  return {
    id,
    label,
    value,
    unit,
    band: { index: 1, label: 'low', quality: 'good', goodness: 0.75, ...band },
  } as RuleResult;
}

describe('the Summary of a report', () => {
  const results = [
    result('sfb', 0.84, 'percent', { goodness: 1 }, 'Same-finger bigrams'),
    result('effort', 6.5, 'effort', { goodness: 0.5 }, 'Effort'),
    result('rolls', 41.234, 'percent', {
      index: null,
      label: null,
      quality: 'neutral',
      goodness: undefined,
    }),
    result('finger_travel', 3, 'distance'),
  ];

  it('is the page’s metrics, in the page’s order, under the page’s captions', () => {
    expect(summaryCells(results).map((c) => c.id)).toEqual(['effort', 'sfb', 'rolls']);
    expect(summaryCells(results).map((c) => c.label)).toEqual(['Effort', 'SFB', 'Rolls']);
  });

  it('writes each value as the page writes it', () => {
    expect(summaryCells(results).map((c) => c.value)).toEqual(['6.50', '0.84%', '41.23%']);
  });

  it('says how good a number is, in the word of its badge', () => {
    const [effort, sfb, rolls] = summaryCells(results);
    expect(effort).toMatchObject({ band: 'Fair', rating: 'fair' });
    expect(sfb).toMatchObject({ band: 'Great', rating: 'great' });
    // A rule with no band rates nothing.
    expect(rolls).toMatchObject({ band: '', rating: null });
  });

  it('leaves out a metric the rule set does not have, and one the Summary does not list', () => {
    const ids = summaryCells(results).map((c) => c.id);
    expect(ids).not.toContain('finger_travel');
    expect(ids).not.toContain('alternation');
  });

  it('writes a value that was not measured as the page does', () => {
    expect(summaryCells([result('effort', null, 'effort')])[0]?.value).toBe('–');
  });

  it('is empty for a report with none of them', () => {
    expect(summaryCells([])).toEqual([]);
  });

  it('lists as many as the page’s Summary does, and takes another list when given one', () => {
    const everything = SUMMARY_IDS.map((id) => result(id, 1, 'count'));
    expect(summaryCells(everything)).toHaveLength(SUMMARY_IDS.length);
    expect(summaryCells(everything, ['sfb', 'effort']).map((c) => c.id)).toEqual(['sfb', 'effort']);
  });
});

describe('Onehand in the Summary', () => {
  const TEXT = 'the quick brown fox jumps over the lazy dog, as we were told; sad dread';
  const resultsOn = (set: RuleSet) =>
    analyze(qwertyAsWritten(), normalizeText(TEXT, { caseMode: 'fold' }), {
      caseMode: 'fold',
      ruleSet: set,
    }).results;

  it.each([
    ['Layouts Doc', layoutsDoc],
    ['cyanophage-like', cyanophage],
  ])('is the one-hand rolls both ways, rated, under the %s rule set', (_name, preset) => {
    const results = resultsOn(preset());
    const onehand = results.find((r) => r.id === 'onehand')!;
    const cells = summaryCells(results);
    expect(cells.find((c) => c.label === 'Onehand')).toEqual({
      id: 'onehand',
      label: 'Onehand',
      value: formatValue(onehand.value, onehand.unit),
      band: RATING_NAMES[ratingOf(onehand.band)!],
      rating: ratingOf(onehand.band),
    });
    expect(onehand.band.label).not.toBeNull();
    expect(cells.map((c) => c.id)).not.toContain('onehand_in');
    // The directional rolls, HSB and Layer taps carry their ratings too.
    const rollsIndex = cells.findIndex((c) => c.id === 'rolls');
    expect(cells.map((c) => c.id).slice(rollsIndex, rollsIndex + 3)).toEqual([
      'rolls',
      'roll_in',
      'roll_out',
    ]);
    for (const id of ['roll_in', 'roll_out', 'hsb', 'layer_taps_per_100']) {
      const cell = cells.find((c) => c.id === id);
      expect(cell, id).toBeDefined();
      expect(cell?.band, id).toBeTruthy();
    }
  });

  it('is left out for a rule set saved before it was counted', () => {
    const before = resultsOn(layoutsDoc()).filter((r) => r.id !== 'onehand');
    expect(summaryCells(before).map((c) => c.label)).not.toContain('Onehand');
  });
});
