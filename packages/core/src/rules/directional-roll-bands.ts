import { analyze } from '../analysis/analyze.js';
import { analysisRun, typedLayout } from '../analysis/settings.js';
import { librarySettings, loadSample } from '../generate/tables.js';
import { compileLayout } from '../layout/compile.js';
import { BUNDLED_LAYOUTS } from '../layouts/index.js';
import { BAND_LABELS, classifyBand } from './bands.js';

/**
 * The calibration of the directional roll rulers (`roll_in`, `roll_out`) on the bundled layouts:
 * Node only, for `pnpm roll-bands`, which prints the measurements and proposed cut points, and the
 * test that keeps the checked-in rulers representative (`docs/research/directional-roll-bands.md`).
 */

export const ROLL_IDS = ['roll_in', 'roll_out'] as const;
export type RollDirection = (typeof ROLL_IDS)[number];
export type RollMeasurement = Record<RollDirection, number> & { id: string };

/** The Library's English news settings and the same analysis path as the generator. */
export async function measureRolls(): Promise<RollMeasurement[]> {
  const sample = await loadSample({ settings: librarySettings('en-general', 'layouts_doc') });
  const { options } = analysisRun(sample.settings, sample.text);
  return BUNDLED_LAYOUTS.map((layout) => {
    const typed = typedLayout(compileLayout(layout), sample.settings.without);
    const { results } = analyze(typed, sample.stream, options);
    const value = (id: RollDirection): number => {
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
export function cutPoints(values: readonly number[]): number[] {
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

/** How many values fall in each band of `bounds`, higher being better. */
export function populations(values: readonly number[], bounds: number[]): number[] {
  const counts = Array<number>(bounds.length + 1).fill(0);
  for (const value of values) {
    const { index } = classifyBand(value, { bounds, direction: 'higher_is_better' });
    counts[index as number]++;
  }
  return counts;
}

/** A band may differ from its ideal population by two layouts: 2–6 at today's Library size. */
export function populationRange(size: number): { min: number; max: number } {
  const ideal = Math.round(size / BAND_LABELS.length);
  return { min: Math.max(1, ideal - 2), max: ideal + 2 };
}

/** Every band's population is within `populationRange` of a Library of `size` layouts. */
export function fits(counts: readonly number[], size: number): boolean {
  const { min, max } = populationRange(size);
  if (counts.length !== BAND_LABELS.length) return false;
  return counts.every((count) => count >= min && count <= max);
}

/** One added or edited layout may cross a boundary when its value is rounded to tenths. */
export function agrees(counts: readonly number[], rounded: readonly number[]): boolean {
  if (counts.length !== rounded.length) return false;
  return counts.every((count, i) => Math.abs(count - rounded[i]) <= 1);
}
