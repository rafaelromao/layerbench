import { CYANOPHAGE_EFFORT_SCALE, THUMB_EFFORT } from './effort.js';
import { FINGER_SPEED, PRESS_DEPTH } from './finger-work.js';
import {
  type Bands,
  type Direction,
  type Family,
  HEIGHT_PREFERENCE,
  type Predicate,
  type Rule,
} from './types.js';

/**
 * Where the colour of cyanophage's per-finger SFB bar saturates: `red = 128 + 6000 * share`, clamped
 * to 255 (`keyboard_svg.js`, the "Same Finger Bigrams" panel in its finger view), a ramp from grey to
 * #ff8080 that stops at a share of 127 / 6000 of the input, 2.117%. It is the one ramp his pages
 * draw for a count of same-finger bigrams (the finger-pair matrix colours pairs of fingers by their
 * own share), though the same constant colours his per-finger skipgram bars, so it is a general
 * ramp and not one he set for SFB: they rate no layout.
 */
export const CYANOPHAGE_SFB_FULL_RED = (127 / 6000) * 100;

/**
 * The nine steps of an Effort's ruler, from the last bound of *min* to the first of *max*: the
 * progression of the Doc's SFB bounds (its six, then two that carry it on), whose steps of 0.10 ·
 * 0.11 · 0.14 · 0.20 · 0.30 · 0.45 · 0.66 are each larger than the one before, by a tenth at first
 * and about half from the fourth, at the same relative places and rounded to whole numbers. The
 * steps are narrow where the layouts cluster and wide where only the worst are, as the Doc's are
 * for SFB.
 */
function effortBounds(min: number, max: number): number[] {
  const sfb = [0.525, 0.625, 0.735, 0.875, 1.075, 1.375, 1.825, 2.485];
  const [first, last] = [sfb[0], sfb[sfb.length - 1]];
  return sfb.map((b) => Math.round(min + ((b - first) * (max - min)) / (last - first)));
}

/**
 * The cyanophage-like rule set's rulers: its own, where it has one. Cyanophage rates nothing, so the
 * only reference is the ramp above, read as a layout's SFB: nine equal steps of 0.2352 from nothing
 * to full red, the ninth, *max*, from 1.881 on (it takes what is above full red too, where his bar
 * stays saturated). Rounded to three decimals, as the Doc's are. His ramp is a finger's share and
 * this reads it as a layout's total, an assumption the guide names.
 *
 * Full scissors, the playground's (adjacent columns, two rows apart, any height), are another count
 * than the Doc's, about twice the Layouts Doc set's `fsb` at the same place among layouts, and he
 * rates them nowhere: the Doc's scissors row is carried to them by place, as `BANDS.fsb` carries it
 * to the Layouts Doc set's, at the same percentiles of keysolve-web's 346 thirty-key layouts.
 * docs/research/fsb-bands.md has the measurements. Effort, his cost for each key, has the ruler drawn
 * on it below. Every other rule has none of its own here and takes the Doc set's.
 */
export const CYANOPHAGE_BANDS: Record<string, Bands> = {
  sfb: {
    direction: 'lower_is_better',
    bounds: [0.235, 0.47, 0.706, 0.941, 1.176, 1.411, 1.646, 1.881],
  },
  fsb: { direction: 'lower_is_better', bounds: [0.097, 0.168, 0.29, 0.436, 0.587, 0.696, 0.876] },
  /**
   * LayerBench's own: *min* up to 400 and *max* above 900, and between them the progression of the
   * Doc's SFB bounds (`effortBounds`), steps of 26 · 28 · 35 · 51 · 77 · 115 · 168.
   */
  effort: { direction: 'lower_is_better', bounds: effortBounds(400, 900) },
};

/**
 * The Doc counts hand balance as even until a 52-48 split and as leaning up to 55-45, shares of the
 * keystrokes per hand; past that it is heavy (ch. 13.4). Its splits are whole percents and it files
 * a layout under the one it prints: every row of its tables with a larger share of 52 is even, of
 * 55 leaning, of 56 heavy. Its shares are rounded, not cut (some rows sum to 101), so a category
 * runs to the half point above its share, 52.5-47.5 and 55.5-44.5, and the rule's value,
 * `|left − right|` in points, to twice the distance of that from 50: 5 and 11.
 */
export const HAND_EVEN_BOUND = 5;
export const HAND_LEANS_BOUND = 11;

/**
 * Band bounds from the Layouts Doc ch. 13.4 (upper bounds of the Min…Max categories); LayerBench's
 * own where the Doc's table has none (Effort, LSB, layer taps); and drawn from the Doc's where it
 * rates another count than LayerBench's (full and half scissors, carried by place among layouts) or
 * labels table cells and prints no row (one-hand rolls). Each entry's comment says which.
 *
 * SFB is the exception to "the Doc's": its table gives six bounds, Min to Mid high, and a dash under
 * High, Very high and Max, and none of its layout rows has an SFB past 1.375 (the highest is
 * Engram's 1.242). The first five are the Doc's. The three dashes are filled by carrying its sequence
 * on, whose steps grow 0.10 · 0.11 · 0.14 · 0.20 · 0.30, then 0.45 · 0.66 · 0.94: 1.825 · 2.485 ·
 * 3.425, each the start of the name it is said of (high above 1.825, very high above 2.485, max
 * above 3.425). Mid high therefore runs to 1.825, past the Doc's own 1.375, which no row of the Doc
 * contradicts.
 */
export const BANDS: Record<string, Bands> = {
  alt: {
    direction: 'higher_is_better',
    bounds: [23.9, 26.8, 29.7, 32.6, 35.4, 38.3, 41.2, 44.1, 47.0],
  },
  roll: {
    direction: 'higher_is_better',
    bounds: [37.8, 39.7, 41.5, 43.3, 45.2, 47.0, 48.8, 50.6, 52.5],
  },
  // LayerBench's directional rulers: independent ninths of the bundled layouts on English news.
  // Both reward rolls; the in:out ratio measures directional preference separately.
  // See docs/research/directional-roll-bands.md.
  roll_in: {
    direction: 'higher_is_better',
    bounds: [21.05, 23.3, 24.7, 25.65, 26.15, 28.05, 30.05, 33.2],
  },
  roll_out: {
    direction: 'higher_is_better',
    bounds: [13.95, 15.2, 16.5, 19.85, 21.5, 22.9, 24.25, 25],
  },
  in_out: { direction: 'higher_is_better', bounds: [0.8, 1.2, 1.7, 2.1, 2.6, 3.0, 3.5, 3.9, 4.4] },
  sfb: {
    direction: 'lower_is_better',
    bounds: [0.525, 0.625, 0.735, 0.875, 1.075, 1.825, 2.485, 3.425],
  },
  sfs: { direction: 'lower_is_better', bounds: [5.3, 5.7, 6.1, 6.5, 6.9, 7.3] },
  /**
   * LayerBench's, from the Doc's: its scissors row (§13.4, `0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 ·
   * 0.7`) is drawn on keysolve-web's count of full scissors, which `fsb` reads about 0.63 times as
   * high, so the row is carried to `fsb` by place among layouts: the Doc's bounds fall at the 3.4 ·
   * 14.0 · 33.0 · 52.4 · 67.2 · 74.8 · 82.9th percentiles of keysolve-web's 346 thirty-key layouts
   * on keysolve's count (whose full scissors are the Doc's Scissors), and these are `fsb` at the
   * same percentiles of the same layouts on the Library's settings. Seven bounds, eight categories,
   * *min* to *very high*, as the Doc's row has. docs/research/fsb-bands.md has the measurements.
   */
  fsb: { direction: 'lower_is_better', bounds: [0.043, 0.086, 0.153, 0.223, 0.296, 0.355, 0.443] },
  /**
   * LayerBench's own: the Doc defines half scissors (§6.7) and rates none. Its scissors row carried
   * to half scissors by place among layouts, as `fsb`'s is: `hsb` at the same percentiles of the
   * same layouts. Eight categories, *min* to *very high*, as the scissors row has.
   * docs/research/hsb-onehand-layer-taps-bands.md has the measurements.
   */
  hsb: { direction: 'lower_is_better', bounds: [2.03, 2.51, 2.9, 3.82, 4.65, 4.98, 5.5] },
  /**
   * The Doc's 3rolls (§8.1, both directions, §8.10), which it rates (green when high) in eight table
   * cells and §13.4 does not: nine equal steps from 0 to 7.7, the way §13.4 draws its positive
   * rulers, are the only such ruler every one of those cells falls in. Read on in + out together, as
   * the Doc, Genkey, keysolve-web, a200 and Oxeylyzer all count them.
   */
  onehand: {
    direction: 'higher_is_better',
    bounds: [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84],
  },
  redir: { direction: 'lower_is_better', bounds: [2.8, 3.6, 4.5, 5.4, 6.2, 7.0, 9.0] },
  pinky_off: { direction: 'lower_is_better', bounds: [1.8, 2.7, 3.5, 4.3, 5.2, 5.9, 6.8] },
  lsb: { direction: 'lower_is_better', bounds: [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0] },
  // The Doc's three categories, the last open-ended ("past that it counts as heavy"): no name for
  // a fourth, which the Doc never gives.
  hand: {
    direction: 'lower_is_better',
    bounds: [HAND_EVEN_BOUND, HAND_LEANS_BOUND],
    labels: ['even', 'leans', 'heavy'],
  },
  // A 55/45 split has a 10-point gap, and 60/40 a 20-point gap. See hand-balance-bands.md.
  total_hand_balance: {
    direction: 'lower_is_better',
    bounds: [10, 20],
    labels: ['even', 'leans', 'heavy'],
  },
  /**
   * LayerBench's own, as the Doc measures no such number: *min* up to 71 and *max* above 106, and
   * between them the progression of the Doc's SFB bounds (`effortBounds`), steps of 2 · 2 · 2 · 4 ·
   * 5 · 8 · 12. docs/research/finger-work.md has the bundled layouts it was read on.
   */
  effort: { direction: 'lower_is_better', bounds: effortBounds(71, 106) },
  /**
   * LayerBench's own, as no source rates layer use, drawn as Effort's are: *min* up to 1 tap per 100
   * symbols (what English prose needs past thirty keys, 0.68) and *max* above 15 (code needs 16.8 to
   * 18.1), and between them the Doc's SFB progression at the same relative places,
   * `1 + 14 × (b − 0.525) / 1.96`: steps of 0.7 · 0.8 · 1.0 · 1.4 · 2.1 · 3.2 · 4.7, narrow where a
   * few taps differ and wide where only heavy tapping is.
   */
  layer_taps: { direction: 'lower_is_better', bounds: [1, 1.7, 2.5, 3.5, 4.9, 7.1, 10.3, 15] },
};

const NO_THUMBS: Predicate = { any_thumb: false };
/**
 * Presses of finger keys only, none of them a space: what the trigram categories (alternation,
 * rolls, one-hand rolls, redirects), hand balance and the shares of keys a finger reaches (pinky
 * off, home row, inner column) are read on, and what they are a share of. The Doc's numbers are of
 * thirty finger keys, space disregarded (§16.4), and its rulers are drawn on them. A thumb press, a
 * letter, a one-shot tap, a held layer, Repeat or the space bar, is a press the hand makes but
 * neither a roll, a change of hands nor a redirect, so a trigram with one is left out of both the
 * count and the total: a tap does not pass for a good trigram, nor thin out the bad ones, and a
 * letter on a thumb does not count as a bad one. Where the space bar or a thumb letter sits would
 * otherwise decide hand balance, and taps and spaces would thin out pinky off.
 */
export const FINGER_PRESSES: Predicate = {
  all: [NO_THUMBS, { none: [{ any_key_kind: 'space' }] }],
};
const NO_CHORDS: Predicate = { is_chord: false };
const SCISSOR_WEIGHT = { adjacent_fingers: 1.0, non_adjacent_fingers: 0.5 };

function rule(id: string, label: string, family: Family, attrs: Partial<Rule>): Rule {
  return {
    id,
    label,
    family,
    enabled: true,
    source: 'ngram',
    score: { weight: 0 },
    ...attrs,
  };
}

/** Same finger, different physical key, excluding two-chord pairs. */
export function sfbWhere(): Predicate {
  return { all: [{ same_finger: true }, { same_key: false }, NO_CHORDS] };
}

/** Adjacent fingers stretched horizontally, or semi-adjacent fingers stretched further. */
export function lsbWhere(): Predicate {
  return {
    all: [
      { same_hand: true },
      NO_THUMBS,
      NO_CHORDS,
      {
        any: [
          { all: [{ rank_delta: { eq: 1 } }, { x_distance: { min: '$global.lsb_adjacent_u' } }] },
          {
            all: [
              { rank_delta: { eq: 2 } },
              { x_distance: { min: '$global.lsb_semi_adjacent_u' } },
            ],
          },
        ],
      },
    ],
  };
}

/** Rows apart with the finger that prefers being higher sitting lower. */
export function scissorWhere(rows: number): Predicate {
  return {
    all: [
      { same_hand: true },
      { same_finger: false },
      NO_THUMBS,
      NO_CHORDS,
      { row_delta: { abs: rows } },
      { finger_height_preference: 'violated' },
    ],
  };
}

/** A two-key roll on one hand plus a key on the other, in either order, fingers alone. */
export function rollWhere(direction: Direction): Predicate {
  return {
    all: [
      FINGER_PRESSES,
      {
        any: [
          {
            all: [
              { hand_pattern: 'aab' },
              { direction, at: [0, 1] },
              { same_finger: false, at: [0, 1] },
            ],
          },
          {
            all: [
              { hand_pattern: 'abb' },
              { direction, at: [1, 2] },
              { same_finger: false, at: [1, 2] },
            ],
          },
        ],
      },
    ],
  };
}

/** The hand changes on every key, fingers alone. */
export function alternationWhere(): Predicate {
  return { all: [{ hand_pattern: 'aba' }, FINGER_PRESSES] };
}

/** What a rule read on the fingers' presses is a share of, as `FINGER_PRESSES` says. */
const OF_FINGERS: Rule['aggregate_opts'] = { of: FINGER_PRESSES };

/** A condition, among the fingers' presses alone. */
function byFingers(where: Predicate): Predicate {
  return { all: [where, FINGER_PRESSES] };
}

/** One hand, changing direction, fingers alone. */
export function redirectWhere(): Predicate {
  return { all: [{ hand_pattern: 'aaa' }, { changes_direction: true }, FINGER_PRESSES] };
}

export function bigramRules(): Rule[] {
  return [
    rule('sfb', 'Same finger bigrams', 'bigram', {
      description: 'Two consecutive keys pressed by the same finger (repeats excluded).',
      ngram: { n: 2, skip: 0 },
      where: sfbWhere(),
      aggregate: 'percent_of_symbols',
      bands: BANDS.sfb,
      score: { weight: 3.0 },
    }),
    rule('sfb_distance', 'SFB distance', 'bigram', {
      description: 'Σ frequency × distance of same finger bigrams (percent-weighted key units).',
      ngram: { n: 2, skip: 0 },
      where: sfbWhere(),
      aggregate: 'sum_distance',
    }),
    rule('sfb_2u', 'SFB ≥ 2 rows', 'bigram', {
      description: 'Same finger bigrams jumping over the home row.',
      ngram: { n: 2, skip: 0 },
      where: { all: [sfbWhere(), { row_delta: { abs_min: 2 } }] },
      // A part of SFB, so a share of the same thing: the two cards read in one unit.
      aggregate: 'percent_of_symbols',
    }),
    rule('repeats', 'Repeated keys', 'bigram', {
      description:
        'The same physical key pressed twice in a row, including a chord and its member.',
      ngram: { n: 2, skip: 0 },
      where: { same_key: true },
      aggregate: 'percent_of_ngrams',
    }),
    rule('lsb', 'Lateral stretch bigrams', 'bigram', {
      description:
        'Adjacent fingers ≥ 2U apart horizontally, or semi-adjacent fingers ≥ 3.5U apart.',
      ngram: { n: 2, skip: 0 },
      where: lsbWhere(),
      aggregate: 'percent_of_ngrams',
      bands: BANDS.lsb,
      score: { weight: 1.0 },
    }),
    rule('fsb', 'Full scissor bigrams', 'bigram', {
      description:
        'Two rows apart with the finger that prefers being higher below the other (adjacent fingers weigh 1, others 0.5).',
      ngram: { n: 2, skip: 0 },
      params: { finger_height_preference: HEIGHT_PREFERENCE },
      where: scissorWhere(2),
      weight: SCISSOR_WEIGHT,
      aggregate: 'percent_of_ngrams',
      bands: BANDS.fsb,
      score: { weight: 1.0 },
    }),
    rule('hsb', 'Half scissor bigrams', 'bigram', {
      description: 'One row apart with the finger that prefers being higher below the other.',
      ngram: { n: 2, skip: 0 },
      params: { finger_height_preference: HEIGHT_PREFERENCE },
      where: scissorWhere(1),
      weight: SCISSOR_WEIGHT,
      aggregate: 'percent_of_ngrams',
      bands: BANDS.hsb,
    }),
    rule('thumb_bigrams', 'Thumb bigrams', 'bigram', {
      description: 'Consecutive presses on the same hand where at least one key is a thumb key.',
      ngram: { n: 2, skip: 0 },
      where: { all: [{ same_hand: true }, { any_thumb: true }, { same_key: false }] },
      aggregate: 'percent_of_ngrams',
    }),
    rule('thumb_double', 'Thumb double taps', 'bigram', {
      description: 'The same thumb key pressed twice in a row (harder than on other fingers).',
      ngram: { n: 2, skip: 0 },
      where: { all: [{ same_key: true }, { is_thumb: true }] },
      aggregate: 'percent_of_ngrams',
    }),
    rule('layer_tap_sfb', 'Layer tap → same finger', 'layer', {
      description: 'A layer tap followed by another key on the same finger (e.g. two thumb taps).',
      ngram: { n: 2, skip: 0 },
      where: { all: [{ same_finger: true }, { key_kind: { in: ['layer_tap'] }, at: [0] }] },
      aggregate: 'percent_of_ngrams',
    }),
  ];
}

export function skipgramRules(): Rule[] {
  return [
    rule('sfs', 'Same finger skipgrams', 'skipgram', {
      description: 'Same finger with one key in between.',
      ngram: { n: 2, skip: 1 },
      where: sfbWhere(),
      aggregate: 'percent_of_ngrams',
      bands: BANDS.sfs,
      score: { weight: 1.0 },
    }),
    rule('sfs_weighted', 'SFS (skip 1–3, weighted)', 'skipgram', {
      description: 'Same finger skipgrams over 1–3 keys weighted 0.5 / 0.25 / 0.125.',
      ngram: { n: 2, skip: [1, 2, 3] },
      where: sfbWhere(),
      aggregate: 'percent_of_ngrams',
    }),
    rule('finger_speed', 'Finger movement (SFS distance)', 'skipgram', {
      description:
        'Distance-weighted same finger skipgrams (Genkey/Oxeylyzer style finger speed component).',
      ngram: { n: 2, skip: [1, 2, 3] },
      where: sfbWhere(),
      aggregate: 'sum_distance',
    }),
    rule('lss', 'Lateral stretch skipgrams', 'skipgram', {
      ngram: { n: 2, skip: 1 },
      where: lsbWhere(),
      aggregate: 'percent_of_ngrams',
    }),
    rule('fss', 'Full scissor skipgrams', 'skipgram', {
      ngram: { n: 2, skip: 1 },
      params: { finger_height_preference: HEIGHT_PREFERENCE },
      where: scissorWhere(2),
      weight: SCISSOR_WEIGHT,
      aggregate: 'percent_of_ngrams',
    }),
    rule('hss', 'Half scissor skipgrams', 'skipgram', {
      ngram: { n: 2, skip: 1 },
      params: { finger_height_preference: HEIGHT_PREFERENCE },
      where: scissorWhere(1),
      weight: SCISSOR_WEIGHT,
      aggregate: 'percent_of_ngrams',
    }),
  ];
}

export function trigramRules(): Rule[] {
  return [
    rule('alternation', 'Alternation', 'trigram', {
      description:
        'Hand changes on every key (L R L / R L R): a share of the trigrams typed by fingers alone, no thumb or space.',
      ngram: { n: 3 },
      where: alternationWhere(),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.alt,
      score: { weight: 0.5 },
    }),
    rule('alt_sfs', 'Alternation with SFS', 'trigram', {
      description:
        'Alternating trigram whose outer keys share a finger, of the trigrams typed by fingers alone.',
      ngram: { n: 3 },
      where: {
        all: [
          { hand_pattern: 'aba' },
          FINGER_PRESSES,
          { same_finger: true, at: [0, 2] },
          { same_key: false, at: [0, 2] },
        ],
      },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
    rule('roll_in', 'Inward rolls', 'trigram', {
      description:
        'Two keys on one hand moving toward the index, then the other hand (or vice versa), of the trigrams typed by fingers alone.',
      ngram: { n: 3 },
      where: rollWhere('inward'),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.roll_in,
    }),
    rule('roll_out', 'Outward rolls', 'trigram', {
      ngram: { n: 3 },
      where: rollWhere('outward'),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.roll_out,
    }),
    rule('rolls', 'Rolls (in + out)', 'trigram', {
      description:
        'Two-key rolls on one hand plus a key on the other hand: a share of the trigrams typed by fingers alone, no thumb or space.',
      ngram: { n: 3 },
      where: { any: [rollWhere('inward'), rollWhere('outward')] },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.roll,
      score: { weight: 0.5 },
    }),
    rule('in_out_ratio', 'In:out roll ratio', 'trigram', {
      description: 'Inward rolls divided by outward rolls.',
      source: 'ngram',
      aggregate: 'ratio',
      aggregate_opts: { numerator: 'roll_in', denominator: 'roll_out' },
      bands: BANDS.in_out,
    }),
    rule('onehand_in', 'One-hand inward (3rolls)', 'trigram', {
      ngram: { n: 3 },
      where: { all: [{ hand_pattern: 'aaa' }, { direction: 'inward' }, FINGER_PRESSES] },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
    rule('onehand_out', 'One-hand outward (3rolls)', 'trigram', {
      ngram: { n: 3 },
      where: { all: [{ hand_pattern: 'aaa' }, { direction: 'outward' }, FINGER_PRESSES] },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
    rule('onehand', 'One-hand rolls (3rolls)', 'trigram', {
      description:
        'All three keys on one hand, moving the same way at both steps, inward or outward: a share of the trigrams typed by fingers alone, no thumb or space.',
      ngram: { n: 3 },
      where: {
        all: [
          { hand_pattern: 'aaa' },
          { any: [{ direction: 'inward' }, { direction: 'outward' }] },
          FINGER_PRESSES,
        ],
      },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.onehand,
    }),
    rule('redirect', 'Redirects', 'trigram', {
      description:
        'One-handed trigram that changes direction: a share of the trigrams typed by fingers alone, no thumb or space.',
      ngram: { n: 3 },
      where: redirectWhere(),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.redir,
      score: { weight: 1.0 },
    }),
    rule('weak_redirect', 'Weak redirects', 'trigram', {
      description:
        'Redirects that do not involve an index finger, of the trigrams typed by fingers alone.',
      ngram: { n: 3 },
      where: {
        all: [redirectWhere(), { none: [{ includes_finger_name: { in: ['index', 'thumb'] } }] }],
      },
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
  ];
}

export function usageRules(): Rule[] {
  return [
    rule('finger_usage', 'Finger usage', 'usage', {
      description: 'Share of keystrokes per finger.',
      ngram: { n: 1 },
      aggregate: 'per_finger',
    }),
    rule('hand_balance', 'Hand balance', 'usage', {
      description:
        'Share of the finger keys’ keystrokes per hand, no thumb or space (value = |left − right|).',
      ngram: { n: 1 },
      where: FINGER_PRESSES,
      aggregate: 'per_hand',
      // The split divides by what it matched; the keys listed under it are shares of the same.
      aggregate_opts: OF_FINGERS,
      bands: BANDS.hand,
    }),
    rule('total_hand_balance', 'Total Hand Balance', 'usage', {
      description:
        'Share of all simulated presses per hand, including thumbs and enabled spaces. Two-handed combos split equally. The value is the gap in percentage points.',
      ngram: { n: 1 },
      aggregate: 'per_hand',
      aggregate_opts: { split_two_hand_combos: true },
      bands: BANDS.total_hand_balance,
    }),
    rule('row_usage', 'Row usage', 'usage', {
      ngram: { n: 1 },
      aggregate: 'per_row',
      breakdown_by: 'row',
    }),
    rule('column_usage', 'Column usage', 'usage', {
      ngram: { n: 1 },
      aggregate: 'per_col',
      breakdown_by: 'col',
    }),
    rule('pinky_off', 'Pinky off home', 'usage', {
      description:
        'Keystrokes on pinky keys outside the home row, of the finger keys’ keystrokes (no thumb or space).',
      ngram: { n: 1 },
      where: byFingers({ all: [{ finger_name: { in: ['pinky'] } }, { row: { in: [-1, 0, 2] } }] }),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
      bands: BANDS.pinky_off,
      score: { weight: 0.5 },
    }),
    rule('home_row', 'Home row usage', 'usage', {
      description:
        'Keystrokes on the home row, of the finger keys’ keystrokes (no thumb or space).',
      ngram: { n: 1 },
      where: byFingers({ row: { in: [1] } }),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
    rule('center_column', 'Inner column usage', 'usage', {
      description:
        'Keystrokes on the inner (index-stretch) columns, of the finger keys’ keystrokes (no thumb or space).',
      ngram: { n: 1 },
      where: byFingers({ is_inner: true }),
      aggregate: 'percent_of_ngrams',
      aggregate_opts: OF_FINGERS,
    }),
    rule('layer_distribution', 'Keystrokes per layer', 'layer', {
      ngram: { n: 1 },
      aggregate: 'per_layer',
      breakdown_by: 'layer',
    }),
    rule('finger_travel', 'Finger travel', 'usage', {
      description: "Cumulative Euclidean travel from each finger's previous key (U per keystroke).",
      source: 'travel',
      travel_mode: 'continuous',
    }),
  ];
}

/** What the Layouts Doc set's Effort and Hard words are read by, a copy for each: see `finger-work.ts`. */
const fingerWork = (): Rule['params'] => ({
  finger_speed: { ...FINGER_SPEED },
  press_depth: PRESS_DEPTH,
  finger_height_preference: { ...HEIGHT_PREFERENCE },
  spreads: [
    { name: 'Full scissors', where: scissorWhere(2), weight: { ...SCISSOR_WEIGHT }, by: 'rows' },
    { name: 'Half scissors', where: scissorWhere(1), weight: { ...SCISSOR_WEIGHT }, by: 'rows' },
    { name: 'Lateral stretches', where: lsbWhere(), by: 'columns' },
  ],
});

export function effortRules(): Rule[] {
  return [
    rule('effort', 'Effort', 'effort', {
      description:
        'How far fingers move to type 100 characters, in key widths: to each key from where the finger is, down to press it, layer keys and thumbs included, and apart in scissors and lateral stretches. A move counts for more on a slower finger.',
      source: 'travel',
      travel_mode: 'returning',
      params: fingerWork(),
      scale: 100,
      bands: BANDS.effort,
    }),
    rule('hard_words', 'Hard words', 'effort', {
      description:
        'Words ranked by effort per character, typed from rest, in key widths (includes layer and shift presses).',
      source: 'word',
      min_length: 4,
      min_count: 2,
      params: fingerWork(),
    }),
  ];
}

/** cyanophage's Effort, and the words ranked by its key costs: the cyanophage-like set's. */
export function cyanophageEffortRules(): Rule[] {
  return [
    rule('effort', 'Effort', 'effort', {
      description: `cyanophage's Effort: its per-key grid, 577 × effort ÷ keystrokes (where the rule set counts them, the characters the layout cannot type among the keystrokes); a thumb press costs ${THUMB_EFFORT} and a space nothing (the grid is editable).`,
      ngram: { n: 1 },
      aggregate: 'weighted_sum',
      scale: CYANOPHAGE_EFFORT_SCALE,
      bands: CYANOPHAGE_BANDS.effort,
    }),
    rule('hard_words', 'Hard words', 'effort', {
      description: 'Words ranked by effort per character (includes extra layer/shift presses).',
      source: 'word',
      min_length: 4,
      min_count: 2,
    }),
  ];
}

export function layerRules(): Rule[] {
  return [
    rule('layer_taps_per_100', 'Layer taps per 100 symbols', 'layer', {
      source: 'stat',
      stat: 'layer_taps_per_100',
      unit: 'per100',
      score: { weight: 1.0 },
      bands: BANDS.layer_taps,
    }),
    rule('one_shots_per_word', 'One-shot activations per word', 'layer', {
      source: 'stat',
      stat: 'one_shots_per_word',
      unit: 'ratio',
    }),
    rule('wasted_one_shots', 'Wasted one-shots', 'layer', {
      description:
        'One-shot layers spent on a key that fell through to another layer, a modifier, another layer key or a key that does nothing.',
      source: 'stat',
      stat: 'wasted_one_shots_pct',
      unit: 'percent',
      bands: { direction: 'lower_is_better', bounds: [1.0, 2.0, 5.0, 10.0, 20.0] },
    }),
    rule('macro_usage', 'Macro presses', 'layer', {
      source: 'stat',
      stat: 'macro_pct',
      unit: 'percent',
    }),
    rule('adaptive_hit_rate', 'Adaptive key hit rate', 'layer', {
      description: 'How often an adaptive key produced its trigger output rather than the default.',
      source: 'stat',
      stat: 'adaptive_hit_rate',
      unit: 'percent',
    }),
    rule('combo_usage', 'Combo presses', 'layer', {
      source: 'stat',
      stat: 'combo_pct',
      unit: 'percent',
    }),
    rule('extra_keystrokes', 'Extra keystrokes per symbol', 'layer', {
      description:
        'Presses per symbol typed, minus one, the space bar left out: layer taps, holds and shifts add to it; a macro or combo typing several symbols takes from it.',
      source: 'stat',
      stat: 'extra_keystrokes',
      unit: 'ratio',
      bands: { direction: 'lower_is_better', bounds: [0.02, 0.04, 0.06, 0.08, 0.1, 0.15] },
      score: { weight: 1.0 },
    }),
  ];
}

export function runRules(): Rule[] {
  return [
    rule('same_hand_runs', 'Same-hand run length', 'trigram', {
      description: 'Mean length of same-hand runs; histogram in breakdown.',
      source: 'run',
      run: { by: 'hand' },
      aggregate: 'histogram',
    }),
    rule('same_hand_strings', 'Same-hand strings', 'trigram', {
      description: 'Words/strings typed on one hand for ≥ 4 keys.',
      source: 'run',
      run: { by: 'hand', min_len: 4 },
      aggregate: 'top_strings',
    }),
  ];
}

/** Every built-in rule, in catalog order. */
export function catalogRules(): Rule[] {
  return [
    ...bigramRules(),
    ...skipgramRules(),
    ...trigramRules(),
    ...usageRules(),
    ...effortRules(),
    ...layerRules(),
    ...runRules(),
  ];
}

export function catalogRule(id: string): Rule | undefined {
  return catalogRules().find((r) => r.id === id);
}
