import type { RuleResult } from '@layerbench/core';
import { SUMMARY_IDS } from './Metrics.js';

/**
 * What each item of the Summary opens after its own metric, where the page has no room to list them
 * all: the metrics that count the same thing another way, or a part of it, nearest first. An item
 * left out has its own alone. Every metric of the presets is under one item, and one only
 * (`summary-details.test.ts`).
 */
const BESIDE: Record<string, readonly string[]> = {
  effort: ['hard_words', 'finger_travel'],
  sfb: ['sfb_distance', 'sfb_2u', 'repeats', 'layer_tap_sfb'],
  sfs: ['sfs_weighted', 'finger_speed'],
  lsb: ['lss'],
  fsb: ['fss'],
  hsb: ['hss'],
  // What is not alternation is typed by one hand, for as long as these say.
  alternation: ['alt_sfs', 'same_hand_runs', 'same_hand_strings'],
  rolls: ['in_out_ratio'],
  onehand: ['onehand_in', 'onehand_out'],
  redirect: ['weak_redirect'],
  pinky_off: ['home_row', 'row_usage', 'column_usage', 'center_column'],
  hand_balance: ['finger_usage'],
  // The balance that counts the thumbs.
  total_hand_balance: ['thumb_bigrams', 'thumb_double'],
  layer_taps_per_100: ['layer_distribution', 'one_shots_per_word', 'wasted_one_shots'],
  // What costs a key more than the symbols typed, or saves one.
  extra_keystrokes: ['macro_usage', 'combo_usage', 'adaptive_hit_rate'],
};

/** The item for the metrics no other has: those of a rule set of the user's own. */
export const OTHER_DETAILS = 'other';

/**
 * The metrics each item of the Summary opens, its own first, by the item's id. A metric whose item is
 * not in the report, as when a rule set leaves its rule out, and one that no item names are together
 * under `OTHER_DETAILS`, which is there only when there are any.
 */
export function summaryDetails(results: readonly RuleResult[]): Map<string, RuleResult[]> {
  const details = new Map<string, RuleResult[]>();
  const placed = new Set<RuleResult>();
  for (const id of SUMMARY_IDS) {
    // Where ids repeat, the one the Summary shows: the last.
    const own = results.findLast((r) => r.id === id);
    if (!own) continue;
    const beside = (BESIDE[id] ?? []).flatMap((other) => results.filter((r) => r.id === other));
    const all = [own, ...beside];
    details.set(id, all);
    for (const r of all) placed.add(r);
  }
  const rest = results.filter((r) => !placed.has(r));
  if (rest.length > 0) details.set(OTHER_DETAILS, rest);
  return details;
}
