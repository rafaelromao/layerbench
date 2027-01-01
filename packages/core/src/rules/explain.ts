/*
 * The words on what a rule's card shows. A module of its own (`@layerbench/core/explain`), out of the
 * package's index: whatever the index exports is in the app's first load, and these words are not
 * needed until a card's **?** is pressed.
 */
import { catalogRule, FINGER_PRESSES, TRIGRAM_PRESSES } from './catalog.js';
import { sameFingerPairs } from './predicates.js';
import { hasPresetDescription, wordedAs } from './references.js';
import {
  COMPOSED_DESCRIPTION,
  DEFAULT_GLOBALS,
  type Globals,
  type Rule,
  type RuleSet,
  type StatKey,
} from './types.js';

/**
 * What the card of a rule's number shows, in words, one part for each thing that can be on it: null
 * for one the rule never has. A card says only the parts it draws.
 */
export interface RuleExplanation {
  /** What the rule counts. */
  counts: string;
  /** What its number is, and what it is a share of. */
  number: string;
  /** Whose the finger bars are. */
  fingers: string | null;
  /** Whose L and R are. */
  hands: string | null;
  /** What the bars are, or the numbers in their place, where the rule breaks its number down. */
  breakdown: string | null;
  /** What is listed, and what each one's number is. */
  list: string | null;
  /** Which way the number is better, and what the badge names. */
  badge: string | null;
}

/** What a rule counts, one and many of it, by how many keys it reads. */
const SEQUENCES = {
  1: ['press', 'presses'],
  2: ['pair', 'pairs'],
  3: ['trigram', 'trigrams'],
} as const;

const keysOf = (rule: Rule) => rule.ngram?.n ?? 2;
const isDistance = (rule: Rule) =>
  rule.aggregate === 'sum_distance' || rule.aggregate === 'mean_distance';
/** Whether the number is a share of what the rule counts over, the aggregate a rule has by default. */
const isPercentOfCounted = (rule: Rule) =>
  rule.aggregate === undefined || rule.aggregate === 'percent_of_ngrams';
/** Whether the rule adds up the work of the fingers (`evalFingerWork`), and not their travel alone. */
const isFingerWork = (rule: Rule) => rule.source === 'travel' && rule.travel_mode === 'returning';
/** Whether the rule's number is its n-grams', the only kind with bars but for travel. */
const countsNgrams = (rule: Rule) =>
  (rule.source ?? 'ngram') === 'ngram' && rule.aggregate !== 'ratio';

/** The finger a rule that asks for one is about (`sharedFingers`). */
const sharedFinger = (n: 1 | 2 | 3) =>
  `the finger that made ${n === 2 ? 'both presses' : 'more than one of its presses'}`;

/** Whose the finger bars are, as the engine credits them (`evalNgram`, `evalTravel`). */
function fingersOf(rule: Rule): string | null {
  if (isFingerWork(rule)) return 'Each bar is a finger’s share of the effort.';
  if (rule.source === 'travel') return 'Each bar is a finger’s share of the distance moved.';
  if (!countsNgrams(rule)) return null;
  const n = keysOf(rule);
  const [one, many] = SEQUENCES[n];
  const paired = sameFingerPairs(rule.where, n).length > 0;
  const whose =
    n === 1
      ? 'A combo is split between its fingers.'
      : paired
        ? `A ${one} counts for ${sharedFinger(n)}: a combo’s other fingers get none of it.`
        : `A ${one} counts for the finger that ends it, not for every finger in it, and a combo that ends it is split between its fingers.`;
  // The bars share out what was counted, whatever the number then makes of it.
  const not =
    rule.aggregate === 'weighted_sum'
      ? ` They are shares of the ${many}, not of the effort.`
      : isDistance(rule)
        ? ` They are shares of the ${many}, not of the distance.`
        : '';
  return `Each bar is a finger’s share of the ${many} counted. ${whose}${not}`;
}

/** Whose L and R are, as the engine credits them. */
function handsOf(rule: Rule): string | null {
  if (isFingerWork(rule)) return 'L and R are each hand’s share of the effort.';
  if (rule.source === 'travel') return 'L and R are each hand’s share of the distance moved.';
  if (!countsNgrams(rule)) return null;
  const n = keysOf(rule);
  const [, many] = SEQUENCES[n];
  const share = `L and R are each hand’s share of the ${many} counted`;
  if (sameFingerPairs(rule.where, n).length > 0)
    return `${share}, by the hand of ${sharedFinger(n)}.`;
  const both =
    rule.aggregate === 'per_hand' && rule.aggregate_opts?.split_two_hand_combos
      ? 'A combo of both hands counts half for each.'
      : 'A combo of both hands is in neither.';
  return `${share}${n === 1 ? '' : ', by the hand that ends it'}. ${both}`;
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three'];
/** `1, 2 and 3`. */
const listed = (items: readonly (string | number)[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** How far apart the keys of a pair are, for a rule that skips the keys between them. */
function apart(rule: Rule): string {
  const skips = [rule.ngram?.skip ?? 0].flat();
  if (skips.length > 1) return ` with ${listed(skips)} keys between them`;
  const [skip = 0] = skips;
  if (skip === 0) return '';
  return ` with ${NUMBER_WORDS[skip] ?? skip} key${skip === 1 ? '' : 's'} between them`;
}

/** What an n-gram rule counts over: what `percent_of_ngrams` is a percentage of. */
function countedOver(rule: Rule): string {
  const n = keysOf(rule);
  const of = rule.aggregate_opts?.of;
  if (n === 3 && sameJson(of, TRIGRAM_PRESSES)) {
    return 'typing trigrams, including direct thumb letters and spaces when Space is on. Layer and modifier actions break the sequence';
  }
  const fingers = sameJson(of, FINGER_PRESSES);
  if (of && !fingers) return `the ${SEQUENCES[n][1]} its rule counts over`;
  switch (n) {
    case 1:
      return fingers
        ? 'the finger keys’ presses, no thumb or space among them'
        : 'all the presses the analysis counts';
    case 3:
      return fingers
        ? 'the trigrams typed by fingers alone, no thumb or space in them'
        : 'all the trigrams pressed';
    default:
      return fingers
        ? `the text’s pairs of finger keys${apart(rule)}, no thumb or space in them`
        : `the text’s pairs of keys${apart(rule)}`;
  }
}

/** How much each thing counted adds, where they do not all add the same: a sentence after others. */
function weighing(rule: Rule, globals: Globals): string {
  const parts: string[] = [];
  const skip = rule.ngram?.skip;
  if (keysOf(rule) === 2 && Array.isArray(skip)) {
    const weights = listed(skip.map((k) => globals.skip_weights[k - 1] ?? 0));
    // Over the pairs, the total is weighed alike; over anything else only what is counted is.
    const both = isPercentOfCounted(rule) || isDistance(rule);
    parts.push(
      `Pairs${apart(rule)} count ${weights}${both ? ', in what is counted and in the total' : ''}.`,
    );
  }
  const w = rule.weight;
  const rest = w?.default ?? 1;
  if (w && keysOf(rule) > 1) {
    const near = w.adjacent_fingers ?? rest;
    const far = w.non_adjacent_fingers ?? rest;
    if (near !== far) {
      const many = keysOf(rule) === 2 ? 'Pairs' : 'Trigrams starting with a pair';
      parts.push(`${many} of adjacent fingers count ${near}, the others ${far}.`);
    } else if (near !== 1) parts.push(`Each counts ${near}.`);
  } else if (w && rest !== 1) parts.push(`Each counts ${rest}.`);
  return parts.map((part) => ` ${part}`).join('');
}

/** The unit a distance is in, by how the set measures it. */
const DISTANCES: Record<Globals['distance_model'], string> = {
  euclid: 'It is in key widths (U).',
  manhattan: 'It is in key widths (U), across plus up or down.',
  squared: 'It is squared, so a long reach counts for more than its length.',
};

const ALL_PRESSES = 'A percentage of all the presses, the space bar’s included.';
/** What each counter counts, and what its number is over (`evalStat`). */
const STATS: Record<StatKey, { counts: string; number: string }> = {
  layer_taps_per_100: {
    counts:
      'Taps on a key that brings a layer on: one-shot, toggle or switch. A key held for a layer and a combo are not counted.',
    number: 'How many there are for every 100 characters typed, spaces left out.',
  },
  one_shots_per_word: {
    counts: 'One-shot layers brought on, each for the next key alone.',
    number: 'How many there are for each word of the text.',
  },
  wasted_one_shots_pct: {
    counts: 'One-shot layers spent on a key that types nothing from them.',
    number: 'A percentage of the one-shot layers brought on.',
  },
  macro_pct: { counts: 'Presses of a key that plays a macro.', number: ALL_PRESSES },
  adaptive_hit_rate: {
    counts: 'Presses of an adaptive key that typed one of its triggers’ outputs, not its default.',
    number: 'A percentage of the presses of adaptive keys.',
  },
  combo_pct: {
    counts: 'Combos: keys pressed together, counted as one press.',
    number: ALL_PRESSES,
  },
  extra_keystrokes: {
    counts: 'Presses past the one each character needs.',
    number:
      'The presses, the space bar’s left out, divided by the characters typed, spaces left out, less one: at 0.05, one press more every 20 characters.',
  },
  keystrokes: {
    counts: 'Every press, the space bar’s included.',
    number: 'How many there are in the text analyzed.',
  },
  hold_pct: { counts: 'Keys held down, for a layer or a modifier.', number: ALL_PRESSES },
  repeat_pct: { counts: 'Presses that repeat the last key.', number: ALL_PRESSES },
};

const statOf = (rule: Rule) => STATS[rule.stat as StatKey] as (typeof STATS)[StatKey] | undefined;

/** What a run is of: keys in a row by one hand, by one finger or on one layer. */
const RUNS = {
  hand: 'one hand presses in a row',
  finger: 'one finger presses in a row',
  layer: 'are pressed in a row on one layer above the first',
} as const;

const isStrings = (rule: Rule) => rule.source === 'run' && rule.aggregate === 'top_strings';

/** What a breakdown is by, as the card's own label names it. */
const BREAKDOWNS: Record<NonNullable<Rule['breakdown_by']>, string> = {
  row: 'row',
  col: 'column',
  layer: 'layer',
  key_kind: 'key kind',
  hand: 'hand',
};
/** Whether the number is a gap between the parts of the rule's breakdown, whichever those are. */
const isBreakdownGap = (rule: Rule) =>
  rule.aggregate === 'per_row' || rule.aggregate === 'per_col' || rule.aggregate === 'per_layer';

/** What an n-gram rule's number is, by its aggregate. */
function ngramNumber(rule: Rule, globals: Globals): string {
  const [one, many] = SEQUENCES[keysOf(rule)];
  // An empty bar is of a finger that presses nothing, which the engine leaves out of the gap.
  const gap = (noun: string) =>
    `The gap between the most used ${noun} and the least used, in percentage points. One with no press is not in it.`;
  switch (rule.aggregate) {
    case 'percent_of_symbols':
      return 'A percentage of the characters typed, spaces left out.';
    case 'percent_of_keystrokes': {
      const more = [
        globals.untyped_in_keystrokes ? 'those the layout cannot type included' : '',
        globals.space_per_word_in_keystrokes ? 'and one for the space after each word' : '',
      ].filter((part) => part !== '');
      const each = 'A percentage of the text’s keystrokes';
      return more.length === 0
        ? `${each}, one for each character.`
        : `${each}: one for each character, ${more.join(', ')}.`;
    }
    case 'count':
      return `How many ${many} it counts in the text analyzed.`;
    case 'per100': {
      const per = rule.aggregate_opts?.per ?? 'symbols';
      const hundred =
        per === 'words'
          ? '100 words'
          : per === 'keystrokes'
            ? '100 presses, the space bar’s included'
            : '100 characters typed, spaces left out';
      return `How many ${many} it counts for every ${hundred}.`;
    }
    case 'sum_distance':
    case 'mean_distance': {
      const between = keysOf(rule) === 3 ? 'first and last keys' : 'two keys';
      const what =
        rule.aggregate === 'sum_distance'
          ? `The distance between the ${between} of each ${one} it counts, added up, for every 100 of ${countedOver(rule)}.`
          : `The average distance between the ${between} of a ${one} it counts.`;
      // The engine has no distance from one hand to the other: such a pair is counted with none.
      const across = sameFingerPairs(rule.where, keysOf(rule)).length > 0;
      return `${what} ${DISTANCES[globals.distance_model]}${across ? '' : ` A ${one} with a key on each hand adds none.`}`;
    }
    case 'per_finger':
      return gap('finger');
    case 'per_row':
    case 'per_layer':
    case 'per_col': {
      const by = rule.breakdown_by;
      if (!by)
        return 'A gap between the parts of a breakdown. This rule has none, so it has no number.';
      return `${gap(BREAKDOWNS[by])}${rule.aggregate === 'per_col' && by === 'col' ? ' Nor are the thumbs.' : ''}`;
    }
    case 'per_hand':
      return 'The gap between the left hand’s share and the right’s, in percentage points.';
    case 'weighted_sum': {
      const over = `the characters typed, spaces included${globals.untyped_in_keystrokes ? ', and those the layout cannot type' : ''}`;
      const scale = rule.scale ?? 1;
      const what =
        keysOf(rule) > 1
          ? `the keys of the ${many} it counts`
          : rule.where
            ? 'the keys it counts'
            : 'every key pressed';
      return `The cost of ${what}, added up and divided by ${over}${scale === 1 ? '' : `, times ${scale}`}.`;
    }
    default:
      return `A percentage of ${countedOver(rule)}.`;
  }
}

/** What the work of the fingers adds up, by what the rule has it count (`FingerWork`). */
function fingerWorkNumber(rule: Rule, globals: Globals): string {
  const { finger_speed, press_depth, spreads } = rule.params ?? {};
  const scale = rule.scale ?? 1;
  const over = `${scale === 1 ? 'each character' : `every ${scale} characters`} typed, spaces included${
    globals.untyped_in_keystrokes ? ', and those the layout cannot type' : ''
  }`;
  const parts = [
    `Each press adds the way to its key${press_depth ? `, and ${press_depth} for going down` : ''}.`,
    'A combo counts as each of its keys.',
    spreads?.length
      ? `${listed(spreads.map(({ name }, i) => (i === 0 ? name : name.toLowerCase())))} add how far they pull two fingers apart, half to each.`
      : '',
    finger_speed ? 'It counts for more on a finger slower than the fastest.' : '',
  ].filter((part) => part !== '');
  return `The distance the fingers move for ${over}. ${DISTANCES[globals.distance_model]} ${parts.join(' ')}`;
}

/** What the number is, by what the engine reads it from. */
function numberOf(rule: Rule, ruleSet: RuleSet, globals: Globals): string {
  if (rule.aggregate === 'ratio') {
    // The parts as `evaluate` finds them: the last of an id that is on, never a ratio.
    const [over, under] = [rule.aggregate_opts?.numerator, rule.aggregate_opts?.denominator].map(
      (id) =>
        ruleSet.rules.findLast(
          (r) => r.id === id && r.enabled !== false && r.aggregate !== 'ratio',
        ),
    );
    return over && under
      ? `${over.label ?? over.id} divided by ${under.label ?? under.id}.`
      : 'One number divided by another. This rule set lacks one of them, so it has no number.';
  }
  switch (rule.source ?? 'ngram') {
    case 'run':
      return isStrings(rule)
        ? 'How many there are for every 100 words of the text.'
        : `The average length of a run: how many keys ${RUNS[rule.run?.by ?? 'hand']}.`;
    case 'word':
      return 'The effort per character of each word ranked, added up every time it is typed and divided by all the words of the text.';
    case 'stat':
      return statOf(rule)?.number ?? 'A counter LayerBench does not have, so it has no number.';
    case 'travel':
      if (isFingerWork(rule)) return fingerWorkNumber(rule, globals);
      return `The distance the fingers move, added up and divided by all the presses, the space bar’s included. It is in key widths (U).${
        rule.travel_mode === 'reset_at_word'
          ? ' Each finger starts every word from its home key.'
          : ' A finger stays where it last pressed.'
      }`;
    default:
      return `${ngramNumber(rule, globals)}${weighing(rule, globals)}`;
  }
}

function breakdownOf(rule: Rule): string | null {
  if (isFingerWork(rule)) return null;
  // Only where no finger moves, as the bars are drawn in its place otherwise.
  if (rule.source === 'travel')
    return 'Under the number is how far each finger moves, in key widths (U).';
  if (rule.source === 'run' && !isStrings(rule))
    return 'Under the number is how many runs there are of each length, in keys.';
  if (rule.source === 'stat' && rule.stat === 'layer_taps_per_100')
    return 'Under the number is each layer’s share of all the presses, by its place from 0, and not of the layer taps.';
  const by = rule.breakdown_by;
  if (!countsNgrams(rule) || !by) return null;
  const n = keysOf(rule);
  const noun = BREAKDOWNS[by];
  const gap = isBreakdownGap(rule);
  return [
    `Each bar is a ${noun}’s share of the ${SEQUENCES[n][1]} counted${n === 1 ? '' : `, by the ${noun} of the last press`}.`,
    gap ? 'The number is the gap between them.' : '',
    by === 'col'
      ? `The thumbs’ presses are apart, as Thumb${rule.aggregate === 'per_col' ? ', and not in the gap' : ''}.`
      : '',
  ]
    .filter((part) => part !== '')
    .join(' ');
}

/** What is listed under the number, as `toItem` and the other sources fill it. */
function listOf(rule: Rule, globals: Globals): string | null {
  if (isFingerWork(rule))
    return 'The keys that take the most effort, each with its percentage of all of it.';
  if (rule.source === 'word')
    return 'The words with the most effort for each character, each with that effort.';
  if (rule.source === 'run')
    return isStrings(rule)
      ? 'The ones that add up to the most keys, each with how many there are for every 100 words of the text.'
      : 'Each length of a run, in keys, with its share of the runs.';
  if (!countsNgrams(rule)) return null;
  const most = `The ${keysOf(rule) === 1 ? 'keys' : SEQUENCES[keysOf(rule)][1]} it counts most`;
  const weighed = weighing(rule, globals) === '' ? '' : ', weighted the same way';
  if (rule.aggregate === 'percent_of_symbols' || isPercentOfCounted(rule))
    return `${most}, each with its percentage of the same total${weighed}.`;
  // What the number is over or adds up instead, which a listed share is not of.
  const not =
    rule.aggregate === 'percent_of_keystrokes'
      ? ', not of the keystrokes'
      : rule.aggregate === 'weighted_sum'
        ? ', not of the effort'
        : isDistance(rule)
          ? ', not of the distance'
          : '';
  return `${most}, each with its percentage of ${countedOver(rule)}${not}${weighed}.`;
}

function badgeOf(rule: Rule): string | null {
  if (!rule.bands) return null;
  const better = rule.bands.direction === 'higher_is_better' ? 'Higher' : 'Lower';
  return `${better} is better. The badge says how good the number is, by where it falls on the rule set’s ruler.`;
}

/**
 * What the presets' rules count that have no `description` and whose condition says it alone. They
 * are not descriptions in the catalog, as a card draws its rule's description, and goldens and saved
 * sets hold it. They are said only of a rule that is the preset's still (`wordedAs`).
 */
const UNDESCRIBED: Readonly<Record<string, string>> = {
  lss: 'Two keys with one key between them, by adjacent fingers ≥ 2U apart horizontally, or semi-adjacent fingers ≥ 3.5U apart.',
  fss: 'Two keys with one key between them, two rows apart, with the finger that prefers being higher below the other.',
  hss: 'Two keys with one key between them, one row apart, with the finger that prefers being higher below the other.',
  roll_out: 'Two keys on one hand moving toward the pinky, then the other hand (or vice versa).',
  onehand_in: 'All three keys on one hand, moving toward the thumb at both steps.',
  onehand_out: 'All three keys on one hand, moving toward the pinky at both steps.',
};

/** The fewest keys the simulation keeps a string of (`flushHandRun`), whatever a rule asks for. */
const STORED_STRING = 4;

/** What a rule counts, read from the rule alone: general where only its condition says it. */
function readsOf(rule: Rule): string {
  // A built-in rule that is not the built-in's any more says so; one composed is all its own.
  const changed = catalogRule(rule.id) ? ', which this rule set changes' : '';
  if (rule.aggregate === 'ratio') return `One number over another${changed}.`;
  switch (rule.source ?? 'ngram') {
    case 'stat':
      return statOf(rule)?.counts ?? 'Nothing LayerBench counts.';
    case 'word':
      return `Words of ${rule.min_length ?? 4} characters or more, typed at least ${rule.min_count ?? 2} times, by effort for each character.`;
    case 'travel':
      if (isFingerWork(rule)) return `The work of the fingers to type the text${changed}.`;
      return 'How far each finger moves to the keys it presses.';
    case 'run':
      return isStrings(rule)
        ? `What one hand types in a row, of ${Math.max(STORED_STRING, rule.run?.min_len ?? STORED_STRING)} keys or more.`
        : `Runs: the keys ${RUNS[rule.run?.by ?? 'hand'].replace(/^are /, '')}.`;
    default: {
      const [, many] = SEQUENCES[keysOf(rule)];
      if (rule.where) return `The ${many} that match its rule${changed}.`;
      const by =
        rule.breakdown_by && keysOf(rule) === 1 ? `, by ${BREAKDOWNS[rule.breakdown_by]}` : '';
      return `All the ${many} the analysis counts${by}.`;
    }
  }
}

/**
 * What a rule counts: in its own words where it has some, and in the preset's where it is still
 * defined as the preset's rule. A description left from a preset in a rule since changed is neither,
 * nor is the one the Composer gives every rule it makes.
 */
function countsOf(rule: Rule, ruleSet: RuleSet): string {
  const own = rule.description !== COMPOSED_DESCRIPTION && !hasPresetDescription(rule);
  if (rule.description && own) return rule.description;
  const preset = wordedAs(rule, ruleSet);
  return (preset && (preset.description ?? UNDESCRIBED[preset.id])) || readsOf(rule);
}

/**
 * What a rule's card shows, read from the rule and the set's globals as the engine reads them, so
 * that a rule a preset or a custom set changes is explained as it counts. **Space** is the view's
 * and not the set's, so nothing here says whether the space bar is among the presses counted.
 */
export function explainRule(rule: Rule, ruleSet: RuleSet): RuleExplanation {
  const globals: Globals = { ...DEFAULT_GLOBALS, ...ruleSet.globals };
  return {
    counts: countsOf(rule, ruleSet),
    number: numberOf(rule, ruleSet, globals),
    fingers: fingersOf(rule),
    hands: handsOf(rule),
    breakdown: breakdownOf(rule),
    list: listOf(rule, globals),
    badge: badgeOf(rule),
  };
}
