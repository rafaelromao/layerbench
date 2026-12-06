import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { analysisRun, typedLayout } from '../analysis/settings.js';
import { librarySettings, loadSample } from '../generate/tables.js';
import { compileLayout } from '../layout/compile.js';
import { BUNDLED_LAYOUTS } from '../layouts/index.js';
import { classifyBand } from './bands.js';
import { BANDS } from './catalog.js';

const IDS = ['roll_in', 'roll_out'] as const;
const PRINT = process.env.ROLL_BANDS === '1';
type Direction = (typeof IDS)[number];
type Measurement = Record<Direction, number> & { id: string };

/** The Library's English news settings and the same analysis path as the generator. */
async function measure(): Promise<Measurement[]> {
  const sample = await loadSample({ settings: librarySettings('en-general', 'layouts_doc') });
  const { options } = analysisRun(sample.settings, sample.text);
  return BUNDLED_LAYOUTS.map((layout) => {
    const typed = typedLayout(compileLayout(layout), sample.settings.without);
    const { results } = analyze(typed, sample.stream, options);
    const value = (id: Direction): number => {
      const v = results.find((result) => result.id === id)?.value;
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw new Error(`${layout.id} has no ${id}`);
      }
      return v;
    };
    return { id: layout.id ?? layout.name, roll_in: value('roll_in'), roll_out: value('roll_out') };
  });
}

/** Nine near-equal groups, rounding the sample to tenths and keeping tied values together. */
function cutPoints(values: readonly number[]): number[] {
  const sorted = values.map((value) => Math.round(value * 10)).sort((a, b) => a - b);
  return Array.from({ length: 8 }, (_, i) => {
    let rank = Math.round((sorted.length * (i + 1)) / 9);
    while (rank < sorted.length && sorted[rank - 1] === sorted[rank]) rank++;
    if (rank === 0 || rank >= sorted.length) {
      throw new Error('Cannot separate nine groups: review the directional roll sample');
    }
    return (sorted[rank - 1] + sorted[rank]) / 20;
  });
}

function populations(values: readonly number[], bounds: number[]): number[] {
  const counts = Array<number>(bounds.length + 1).fill(0);
  for (const value of values) {
    const { index } = classifyBand(value, { bounds, direction: 'higher_is_better' });
    counts[index as number]++;
  }
  return counts;
}

describe('directional roll calibration on the Library’s English news', () => {
  it('keeps ties together when choosing the cut points', () => {
    const values = Array.from({ length: 18 }, (_, i) => i);
    values[4] = values[3];
    expect(cutPoints(values)).toEqual([1.5, 4, 5.5, 7.5, 9.5, 11.5, 13.5, 15.5]);
  });

  it('holds the rulers to the current bundled layouts', { timeout: 180_000 }, async () => {
    const measured = await measure();
    if (PRINT) console.log(JSON.stringify(measured, null, 2));
    for (const id of IDS) {
      const values = measured.map((row) => row[id]);
      const rounded = values.map((value) => Math.round(value * 10) / 10);
      const bounds = cutPoints(values);
      const counts = populations(values, bounds);
      const roundedCounts = populations(rounded, bounds);
      if (PRINT) {
        console.log(JSON.stringify({ id, bounds, counts, roundedCounts }));
      } else {
        expect(BANDS[id].bounds, `${id}: run pnpm roll-bands and review drift`).toEqual(bounds);
        expect(counts, `${id}: rounded sample must preserve band populations`).toEqual(
          roundedCounts,
        );
      }
    }
  });
});
