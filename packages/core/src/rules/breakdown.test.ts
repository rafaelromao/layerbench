import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { normalizeText } from '../corpus/normalize.js';
import { eighteenKeys } from '../fixtures/boards.js';
import { FIXTURE_EN, FIXTURE_PT } from '../fixtures/index.js';
import { importTextLayout } from '../layout/text.js';
import type { Layout } from '../layout/types.js';
import { layoutsDoc } from './presets.js';

/**
 * What the usage rules break their number down by: rows, columns and layers. A thumb key's column
 * is its thumb index (geometry), never a finger's column, so a thumb press is not counted as one.
 */
const OPTS = { caseMode: 'fold' } as const;

const QWERTY_ROWS = 'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /';
const qwerty = (thumbs: string) => importTextLayout(`${QWERTY_ROWS}\n${thumbs}`, '3x5+2').layout;

function usageOf(layout: Layout, text: string) {
  const report = analyze(layout, normalizeText(text, OPTS), { ...OPTS, ruleSet: layoutsDoc() });
  return (id: string) => report.results.find((r) => r.id === id)!;
}

const total = (breakdown: Record<string, number>) =>
  Object.values(breakdown).reduce((a, b) => a + b, 0);

describe('column usage', () => {
  it.each([
    // Its 1222+2 board has no outer pinky column, and its thumbs hold the layers its . and digits
    // are typed on.
    ['eighteen keys on English', eighteenKeys(), FIXTURE_EN],
    // ç on the left thumb, typed on Portuguese.
    ['Qwerty with ç on a thumb on Portuguese', qwerty('ç space'), FIXTURE_PT],
  ])('gives thumb presses an entry of their own, outside the columns: %s', (_n, layout, text) => {
    const read = usageOf(layout, text);
    const rows = read('row_usage').breakdown;
    const columns = read('column_usage');
    expect(rows['3']).toBeGreaterThan(0);
    expect(columns.breakdown.thumb).toBeCloseTo(rows['3'], 9);
    expect(columns.breakdown['0']).toBeUndefined();
    expect(total(columns.breakdown)).toBeCloseTo(100, 9);
    // Its number, the spread, is the columns' alone: the thumbs are not a column.
    const fingers = Object.entries(columns.breakdown)
      .filter(([k]) => k !== 'thumb')
      .map(([, v]) => v);
    expect(columns.value).toBeCloseTo(Math.max(...fingers) - Math.min(...fingers), 9);
  });

  it('is the fingers’ columns alone where no thumb is pressed', () => {
    const read = usageOf(qwerty('space'), FIXTURE_EN);
    const { breakdown, value } = read('column_usage');
    expect(read('row_usage').breakdown['3']).toBeUndefined();
    expect(Object.keys(breakdown).sort()).toEqual(['1', '2', '3', '4', '5']);
    expect(total(breakdown)).toBeCloseTo(100, 9);
    const values = Object.values(breakdown);
    expect(value).toBeCloseTo(Math.max(...values) - Math.min(...values), 9);
  });
});

describe('what a result’s breakdown is keyed by', () => {
  it('is said by the usage rules that break their number down, and by no other', () => {
    const read = usageOf(eighteenKeys(), FIXTURE_EN);
    expect(read('row_usage').breakdown_by).toBe('row');
    expect(read('column_usage').breakdown_by).toBe('col');
    expect(read('layer_distribution').breakdown_by).toBe('layer');
    for (const id of [
      'sfb',
      'finger_usage',
      'hand_balance',
      'total_hand_balance',
      'layer_taps_per_100',
      'same_hand_runs',
    ])
      expect(read(id).breakdown_by, id).toBeUndefined();
  });

  it('is said only where the engine keys the breakdown by it: n-gram rules', () => {
    // A stat rule that declares one keeps its own breakdown, which is not keyed by it.
    const set = layoutsDoc();
    const stated = {
      ...set,
      rules: set.rules.map((r) =>
        r.id === 'layer_taps_per_100' ? { ...r, breakdown_by: 'row' as const } : r,
      ),
    };
    const report = analyze(eighteenKeys(), normalizeText(FIXTURE_EN, OPTS), {
      ...OPTS,
      ruleSet: stated,
    });
    expect(report.results.find((r) => r.id === 'layer_taps_per_100')!.breakdown_by).toBeUndefined();
  });
});
