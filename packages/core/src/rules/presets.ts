import { CYANOPHAGE_BANDS, catalogRules, cyanophageEffortRules, redirectWhere } from './catalog.js';
import type { Rule, RuleSet } from './types.js';

export const PRESET_IDS = ['layouts_doc', 'cyanophage'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

/**
 * The Layouts Doc definitions, each rule carrying the ruler the catalog gives it: the Doc's bounds,
 * SFB's carried on past its last threshold, full and half scissors' carried by place from the Doc's
 * scissors row, and LayerBench's own where the Doc has none (`BANDS` says which).
 */
export function layoutsDoc(): RuleSet {
  return {
    id: 'layouts_doc',
    name: 'Layouts Doc',
    description:
      'Definitions and bands from the Keyboard Layouts Doc (3rd ed.), SFB’s carried on past the Doc’s last threshold, full scissors’ carried to LayerBench’s count by place among layouts, and Effort’s LayerBench’s own. Effort is how far the fingers move to type the text, read from the Doc’s distances, scissors and lateral stretches. Thumbs included, but for the trigram categories, hand balance, pinky off, home row and inner column, read on the fingers’ presses; no composite score. Space is excluded unless Space is turned on, and always from those; SFB and its ≥ 2 rows part are shares of the characters typed either way, the way the Doc’s analyzer counts SFB.',
    globals: {},
    rules: catalogRules(),
    score_enabled: false,
  };
}

/**
 * Column-pair lateral stretches, adjacent-column scissors, bigrams normalized over keystrokes, the
 * characters the layout cannot type among them.
 */
export function cyanophage(): RuleSet {
  const effort = new Map(cyanophageEffortRules().map((r) => [r.id, r]));
  const rules = catalogRules()
    .map((r): Rule => effort.get(r.id) ?? r)
    .map((r): Rule => {
      if (r.id === 'lsb') {
        return {
          ...r,
          label: 'Lat stretch bigrams (column pairs)',
          description: 'cyanophage: inner-column key with a middle-finger key (any rows).',
          where: {
            all: [
              { same_hand: true },
              { any_thumb: false },
              { any_inner: true },
              { includes_finger_name: { in: ['middle'] } },
              { same_finger: false },
            ],
          },
        };
      }
      if (r.id === 'fsb') {
        return {
          ...r,
          label: 'Scissors (adjacent columns, 2 rows)',
          description:
            'cyanophage: keys in adjacent columns, two rows apart, typed by two fingers of one hand.',
          where: {
            all: [
              { same_hand: true },
              { same_finger: false },
              { any_thumb: false },
              { col_delta: { abs: 1 } },
              { row_delta: { abs_min: 2 } },
            ],
          },
          weight: null,
        };
      }
      if (r.id === 'redirect') {
        return {
          ...r,
          where: { all: [redirectWhere(), { same_finger: false, at: [0, 2] }] },
          description: 'cyanophage: direction change with three different fingers.',
        };
      }
      if (r.id === 'weak_redirect') {
        // His weak redirect is one of his redirects, three different fingers, with no index finger.
        return {
          ...r,
          where: {
            all: [
              redirectWhere(),
              { same_finger: false, at: [0, 2] },
              { none: [{ includes_finger_name: { in: ['index', 'thumb'] } }] },
            ],
          },
          description:
            'cyanophage: a redirect with three different fingers, none of them an index.',
        };
      }
      return r;
    })
    .map(
      (r): Rule =>
        (r.aggregate === 'percent_of_ngrams' || r.aggregate === 'percent_of_symbols') &&
        r.source === 'ngram' &&
        r.ngram?.n === 2
          ? { ...r, aggregate: 'percent_of_keystrokes' }
          : r,
    )
    // The ruler is part of the rule set: this one's SFB reads on cyanophage's own ramp, and its
    // scissors, the playground's, on the Doc's row carried to them.
    .map((r): Rule => (CYANOPHAGE_BANDS[r.id] ? { ...r, bands: CYANOPHAGE_BANDS[r.id] } : r));

  return {
    id: 'cyanophage',
    name: 'cyanophage-like',
    description:
      'cyanophage’s Effort, column-pair LSBs, adjacent-column scissors, bigram percentages over keystrokes (+ one space per word, and the characters the layout cannot type), repeats excluded. SFB is rated on the ramp cyanophage colours it by, and the scissors on the Doc’s scissors ruler carried to them by place among layouts.',
    globals: {
      space_per_word_in_keystrokes: true,
      untyped_in_keystrokes: true,
      cross_word: 'reset',
    },
    rules,
    score_enabled: false,
  };
}

/** A preset by id; unknown ids fall back to the Layouts Doc set. */
export function getPreset(id: string): RuleSet {
  switch (id) {
    case 'cyanophage':
      return cyanophage();
    default:
      return layoutsDoc();
  }
}

export function allPresets(): RuleSet[] {
  return PRESET_IDS.map(getPreset);
}
