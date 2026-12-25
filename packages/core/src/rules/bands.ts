import type { BandResult, Bands, RuleResult } from './types.js';

/** Category names for a nine-band scale (Layouts Doc ch. 13.4). */
export const BAND_LABELS = [
  'min',
  'very_low',
  'low',
  'mid_low',
  'mid',
  'mid_high',
  'high',
  'very_high',
  'max',
] as const;

const NEUTRAL: BandResult = { index: null, label: null, quality: 'neutral' };

function pad(list: string[], n: number): string[] {
  if (list.length >= n) return list;
  return [...list, ...Array(n - list.length).fill('max')];
}

/**
 * Place a value in its band. `bounds` are ascending upper bounds, so a value falls in the first
 * category it does not exceed; `direction` decides which end is good.
 */
export function classifyBand(value: number | null | undefined, bands?: Bands | null): BandResult {
  if (value === null || value === undefined) return NEUTRAL;
  if (!bands || !Array.isArray(bands.bounds) || bands.bounds.length === 0) return NEUTRAL;

  const bounds = bands.bounds;
  const direction = bands.direction ?? 'lower_is_better';
  const found = bounds.findIndex((b) => value <= b);
  const idx = found === -1 ? bounds.length : found;
  const n = bounds.length + 1;
  const labels = bands.labels ?? pad([...BAND_LABELS].slice(0, n), n);
  const label = labels[idx] ?? 'beyond';
  const position = idx / Math.max(1, n - 1);
  const goodness = direction === 'lower_is_better' ? 1 - position : position;
  const quality = goodness >= 0.66 ? 'good' : goodness >= 0.33 ? 'ok' : 'bad';
  return { index: idx, label, quality, goodness };
}

/**
 * How good a number is, best first: one ruler for every metric, whatever its own ruler's steps are
 * called, how many there are and which end of it is good.
 */
export const RATINGS = ['great', 'good', 'fair', 'weak', 'poor'] as const;
export type Rating = (typeof RATINGS)[number];

/**
 * What a band rates its number: the ruler's steps from best to worst in five equal parts. Of nine
 * steps the best two are great, the next two good, the middle one fair, the next two weak and the
 * worst two poor. Null for a number with no band.
 */
export function ratingOf({ index, goodness }: BandResult): Rating | null {
  if (index === null || goodness === undefined) return null;
  const top = RATINGS.length - 1;
  // A step where one part ends and the better begins is the better's, whatever a division leaves in
  // the last digit.
  return RATINGS[top - Math.min(top, Math.floor(goodness * RATINGS.length + 1e-9))];
}

/** The same numbers with no band, for a layout whose numbers say nothing of how good it is. */
export function unrated(results: readonly RuleResult[]): RuleResult[] {
  return results.map((r) => ({ ...r, band: NEUTRAL }));
}

/** Band name for display. */
export function humanBand(label: string | null | undefined): string {
  return label ? label.replace(/_/g, ' ') : '';
}
