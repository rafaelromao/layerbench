import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { analysisRun, typedLayout } from '../analysis/settings.js';
import { librarySettings, loadSample } from '../generate/tables.js';
import { compileLayout } from '../layout/compile.js';
import { BUNDLED_LAYOUTS } from '../layouts/index.js';
import { BAND_LABELS, classifyBand } from './bands.js';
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

/** A band may differ from its ideal population by two layouts: 2–6 at today's Library size. */
function populationRange(size: number): { min: number; max: number } {
  const ideal = Math.round(size / BAND_LABELS.length);
  return { min: Math.max(1, ideal - 2), max: ideal + 2 };
}

function fits(counts: readonly number[], size: number): boolean {
  const { min, max } = populationRange(size);
  if (counts.length !== BAND_LABELS.length) return false;
  return counts.every((count) => count >= min && count <= max);
}

/** One added or edited layout may cross a boundary when its value is rounded to tenths. */
function agrees(counts: readonly number[], rounded: readonly number[]): boolean {
  if (counts.length !== rounded.length) return false;
  return counts.every((count, i) => Math.abs(count - rounded[i]) <= 1);
}

describe('directional roll calibration on the Library’s English news', () => {
  it('keeps ties together when choosing the cut points', () => {
    const values = Array.from({ length: 18 }, (_, i) => i);
    values[4] = values[3];
    expect(cutPoints(values)).toEqual([1.5, 4, 5.5, 7.5, 9.5, 11.5, 13.5, 15.5]);
  });

  it('allows a single layout to be added, removed or moved to another band', () => {
    const baseline = [4, 4, 4, 4, 4, 4, 3, 4, 4];
    for (const size of [34, 35, 36]) {
      expect(populationRange(size)).toEqual({ min: 2, max: 6 });
    }
    for (let from = 0; from < baseline.length; from++) {
      const removed = [...baseline];
      removed[from]--;
      expect(fits(removed, 34)).toBe(true);
      const added = [...baseline];
      added[from]++;
      expect(fits(added, 36)).toBe(true);
      for (let to = 0; to < baseline.length; to++) {
        const moved = [...removed];
        moved[to]++;
        expect(fits(moved, 35)).toBe(true);
      }
    }
    // A pile-up like the original 2:1 ruler, or an empty band, still needs review.
    expect(fits([0, 1, 2, 2, 2, 2, 2, 2, 22], 35)).toBe(false);
    expect(fits([0, 5, 5, 5, 4, 4, 4, 4, 4], 35)).toBe(false);
  });

  it('tolerates one rounded measurement crossing a cut, but not substantial disagreement', () => {
    const bounds = [10, 20, 30, 40, 50, 60, 70, 80];
    const values = [10.04, 15, 25, 35, 45, 55, 65, 75, 85];
    const counts = populations(values, bounds);
    const rounded = populations(
      values.map((value) => Math.round(value * 10) / 10),
      bounds,
    );
    expect(counts).not.toEqual(rounded);
    expect(agrees(counts, rounded)).toBe(true);
    expect(agrees([2, 4, 4, 4, 4, 4, 4, 4, 5], [4, 2, 4, 4, 4, 4, 4, 4, 5])).toBe(false);
  });

  it('keeps the checked-in rulers representative', { timeout: 180_000 }, async () => {
    const measured = await measure();
    if (PRINT) console.log(JSON.stringify(measured, null, 2));
    for (const id of IDS) {
      const values = measured.map((row) => row[id]);
      const rounded = values.map((value) => Math.round(value * 10) / 10);
      const bounds = BANDS[id].bounds;
      const counts = populations(values, bounds);
      const roundedCounts = populations(rounded, bounds);
      if (PRINT) {
        const proposedBounds = cutPoints(values);
        console.log(
          JSON.stringify({
            id,
            bounds,
            counts,
            roundedCounts,
            allowed: populationRange(values.length),
            proposedBounds,
            proposedCounts: populations(values, proposedBounds),
          }),
        );
      } else {
        const allowed = populationRange(values.length);
        const hint = `${id}: ${allowed.min}–${allowed.max} per band; run pnpm roll-bands`;
        expect(fits(counts, values.length), `${hint}; exact counts: ${counts}`).toBe(true);
        expect(fits(roundedCounts, values.length), `${hint}; rounded: ${roundedCounts}`).toBe(true);
        expect(agrees(counts, roundedCounts), `${id}: rounding changed populations`).toBe(true);
      }
    }
  });
});
