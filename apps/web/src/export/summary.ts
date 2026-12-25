import { type Rating, type RuleResult, ratingOf } from '@layerbench/core';
import { formatValue, RATING_NAMES, shortLabel } from '../components/format.js';
import { SUMMARY_IDS } from '../components/Metrics.js';

/**
 * One number of the Summary the page shows under a board, as the image gives it: what it is called
 * there, its value written as there, and how good it is, in the word of its badge.
 */
export interface SummaryCell {
  id: string;
  /** The short caption of the page's Summary: `Effort`, `SFB`, `Alt`. */
  label: string;
  /** The value as the page writes it: `6.55`, `0.84%`. */
  value: string;
  /** The word of its badge, `Good`, or empty for a number that has none. */
  band: string;
  rating: Rating | null;
}

/**
 * The Summary of a report: the same metrics, in the same order, under the same captions and with the
 * same values as the page's own (`SummaryStrip`), so the image and the screen cannot disagree. A
 * metric the rule set does not have is left out there, and so here.
 */
export function summaryCells(
  results: readonly RuleResult[],
  ids: readonly string[] = SUMMARY_IDS,
): SummaryCell[] {
  const byId = new Map(results.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    const rating = ratingOf(r.band);
    return [
      {
        id,
        label: shortLabel(id, r.label),
        value: formatValue(r.value, r.unit),
        band: rating ? RATING_NAMES[rating] : '',
        rating,
      },
    ];
  });
}
