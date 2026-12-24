import { analyze, getPreset, normalizeText, PRESET_IDS, type RuleResult } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { qwertyAsWritten } from '../test/qwerty.js';
import { SUMMARY_IDS } from './Metrics.js';
import { OTHER_DETAILS, summaryDetails } from './summary-details.js';

const report = (preset: string): RuleResult[] =>
  analyze(qwertyAsWritten(), normalizeText('the quick brown fox', { caseMode: 'fold' }), {
    caseMode: 'fold',
    ruleSet: getPreset(preset),
  }).results;

const ids = (results: readonly RuleResult[] | undefined) => results?.map((r) => r.id);

describe('what each item of the Summary opens', () => {
  it.each(PRESET_IDS)('is every metric of %s, each once, its own first', (preset) => {
    const results = report(preset);
    const details = summaryDetails(results);
    expect([...details.keys()]).toEqual(
      SUMMARY_IDS.filter((id) => results.some((r) => r.id === id)),
    );
    for (const [id, own] of details) expect(own[0].id).toBe(id);
    expect(
      [...details.values()]
        .flat()
        .map((r) => r.id)
        .sort(),
    ).toEqual(results.map((r) => r.id).sort());
  });

  it('puts the same-finger numbers under SFB', () => {
    const details = summaryDetails(report('layouts_doc'));
    expect(ids(details.get('sfb'))).toEqual([
      'sfb',
      'sfb_distance',
      'sfb_2u',
      'repeats',
      'layer_tap_sfb',
    ]);
    expect(ids(details.get('roll_in'))).toEqual(['roll_in']);
  });

  it('keeps apart the metrics that no item has', () => {
    const results = report('layouts_doc');
    const own = { ...results[0], id: 'mine', label: 'Mine' };
    // Without LSB's rule its companion has no item to be under.
    const some = [...results.filter((r) => r.id !== 'lsb'), own];
    const details = summaryDetails(some);
    expect(details.has('lsb')).toBe(false);
    expect(ids(details.get(OTHER_DETAILS))).toEqual(['lss', 'mine']);
    expect([...details.values()].flat()).toHaveLength(some.length);
  });
});
