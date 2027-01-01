import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { normalizeText } from '../corpus/normalize.js';
import type { Binding, Layout } from '../layout/types.js';
import { CLASSIC_LAYOUTS } from '../layouts/index.js';
import { catalogRules } from './catalog.js';
import { explainRule } from './explain.js';
import { allPresets, cyanophage, layoutsDoc } from './presets.js';
import { parseRuleSet } from './serialize.js';
import {
  COMPOSED_DESCRIPTION,
  type Globals,
  type Rule,
  type RuleResult,
  type RuleSet,
} from './types.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/** Qwerty as written, with `ç` on both index fingers' home keys and `ñ` on the left ring and middle's. */
function board(): Layout {
  const qwerty = structuredClone(CLASSIC_LAYOUTS.find((l) => l.id === 'qwerty')!);
  const base = [qwerty.layers[0].id];
  qwerty.combos = [
    { id: 'both', keys: ['LHI', 'RHI'], binding: kp('ç'), layers: base, role: 'typing' },
    { id: 'left', keys: ['LHR', 'LHM'], binding: kp('ñ'), layers: base, role: 'typing' },
  ];
  return qwerty;
}

const setOf = (rules: Rule[], globals: Partial<Globals> = {}): RuleSet =>
  parseRuleSet({ id: 'mine', name: 'Mine', globals, rules });

/** A rule of a preset, or one made here, as a set has it, with what the engine makes of a text. */
function read(rule: Rule, text: string, set: RuleSet = setOf([rule])) {
  const report = analyze(board(), normalizeText(text, { caseMode: 'fold' }), {
    caseMode: 'fold',
    ruleSet: set,
  });
  expect(report.coverage.unproducible.size).toBe(0);
  const inSet = set.rules.findLast((r) => r.id === rule.id)!;
  const result = report.results.find((r) => r.id === rule.id)!;
  return { result, words: explainRule(inSet, set) };
}

const catalog = (id: string): Rule => catalogRules().find((r) => r.id === id)!;
/** A rule as the cyanophage-like set has it. */
const cyano = (id: string): Rule => cyanophage().rules.find((r) => r.id === id)!;
const made = (attrs: Partial<Rule>): Rule => ({ id: 'custom_1', ...attrs }) as Rule;
/** The fingers with a bar, and how tall each is. */
const bars = (r: RuleResult) =>
  Object.fromEntries(Object.entries(r.per_finger).filter(([, v]) => v > 0));

describe('whose the bars and the hands are said to be', () => {
  it('is the finger and the hand that end it, for a pair or a trigram', () => {
    // Ring, pinky, middle.
    const { result, words } = read(catalog('redirect'), 'sad');
    expect(bars(result)).toEqual({ LM: 100 });
    expect(result.per_hand).toEqual({ L: 100 });
    expect(words.fingers).toContain('for the finger that ends it, not for every finger in it');
    expect(words.hands).toContain('by the hand that ends it');
    // Thumbs aside, an alternation goes to the hand it ends on.
    expect(read(catalog('alternation'), 'aka').result.per_hand).toEqual({ L: 100 });
  });

  it('is the one that made both presses, for a rule that asks for one finger', () => {
    // `ñ` is the ring and the middle finger's; with `w`, the ring finger makes both presses.
    const { result, words } = read(catalog('sfb'), 'wñ');
    expect(bars(result)).toEqual({ LR: 100 });
    expect(words.fingers).toContain('for the finger that made both presses');
    expect(words.fingers).toContain('other fingers get none of it');
    expect(words.hands).toContain('by the hand of the finger that made both presses');
  });

  it('is the one its outer keys share, for a trigram that asks for that', () => {
    // The middle finger's `d` and `e` around the other hand's `k`.
    const { result, words } = read(catalog('alt_sfs'), 'dke');
    expect(bars(result)).toEqual({ LM: 100 });
    expect(words.fingers).toContain('for the finger that made more than one of its presses');
  });

  it('splits a combo that ends a pair between its fingers, and leaves one of both hands out', () => {
    const pairs = made({ ngram: { n: 2 }, where: { same_key: false } });
    const left = read(pairs, 'añ');
    expect(bars(left.result)).toEqual({ LR: 50, LM: 50 });
    expect(left.result.per_hand).toEqual({ L: 100 });
    expect(left.words.fingers).toContain('a combo that ends it is split between its fingers');
    const both = read(pairs, 'aç');
    expect(bars(both.result)).toEqual({ LI: 50, RI: 50 });
    expect(both.result.per_hand).toEqual({});
    expect(both.words.hands).toContain('A combo of both hands is in neither');
  });

  it('is each press’s own, for single keys, a combo split between its fingers', () => {
    const { result, words } = read(catalog('finger_usage'), 'ñ');
    expect(bars(result)).toEqual({ LR: 50, LM: 50 });
    expect(words.fingers).toContain('A combo is split between its fingers');
    expect(words.fingers).not.toContain('ends it');
  });

  it('leaves a two-handed combo out of both hands, or splits it where the rule does', () => {
    const none = read(catalog('hand_balance'), 'ça');
    expect(none.result.per_hand).toEqual({ L: 50 });
    expect(none.words.hands).toContain('A combo of both hands is in neither');
    const half = read(catalog('total_hand_balance'), 'ça');
    expect(half.result.per_hand).toEqual({ L: 75, R: 25 });
    expect(half.words.hands).toContain('A combo of both hands counts half for each');
    expect(read(catalog('redirect'), 'sad').words.hands).toContain('is in neither');
  });

  it('is of the distance moved, for travel', () => {
    const { result, words } = read(catalog('finger_travel'), 'qaz');
    expect(bars(result)).toEqual({ LP: 100 });
    expect(words.fingers).toContain('share of the distance moved');
    expect(words.hands).toContain('share of the distance moved');
  });

  it('is nothing where the engine credits no finger: words, runs, counters and ratios', () => {
    for (const id of ['hard_words', 'same_hand_runs', 'macro_usage', 'in_out_ratio']) {
      const words = explainRule(catalog(id), layoutsDoc());
      expect([words.fingers, words.hands], id).toEqual([null, null]);
    }
  });
});

describe('where the bars are not shares of the number', () => {
  it('says that the finger work’s are of the effort', () => {
    // `f` costs its press, and `p` the way up too, on the slowest finger.
    const { result, words } = read(catalog('effort'), 'pf');
    expect(result.per_finger.RP).toBeGreaterThan(90);
    expect((result.per_finger.RP ?? 0) + (result.per_finger.LI ?? 0)).toBeCloseTo(100);
    expect(words.fingers).toBe('Each bar is a finger’s share of the effort.');
    expect(result.per_hand.R).toBeCloseTo(result.per_finger.RP as number);
    expect(words.hands).toBe('L and R are each hand’s share of the effort.');
  });

  it('says that a sum of key costs’ are of the presses, not of the effort', () => {
    // `p` costs, and `f` on the home row nothing: the bars are even all the same.
    const { result, words } = read(cyano('effort'), 'pf');
    expect(bars(result)).toEqual({ RP: 50, LI: 50 });
    expect(words.fingers).toContain('not of the effort');
  });

  it.each(['sum_distance', 'mean_distance'] as const)(
    'says that %s’s are of the pairs',
    (aggregate) => {
      // `my` is two rows apart and `de` one: a bar for the finger of each, both the same.
      const { result, words } = read({ ...catalog('sfb_distance'), aggregate }, 'my de');
      expect(bars(result)).toEqual({ RI: 50, LM: 50 });
      expect(words.fingers).toContain('not of the distance');
    },
  );

  it('says that a gap is between the bars, or between the hands', () => {
    // `f` four times, `d` twice, and eight fingers with none: 66.7 against 33.3, not against 0.
    const usage = read(catalog('finger_usage'), 'ffffdd');
    expect(usage.result.value).toBeCloseTo(100 / 3);
    expect(usage.words.number).toMatch(/^The gap between the most used finger and the least used/);
    expect(usage.words.number).toContain('One with no press is not in it');
    for (const id of ['hand_balance', 'total_hand_balance']) {
      const hands = read(catalog(id), 'ffffjj');
      expect(hands.result.value).toBeCloseTo(100 / 3);
      expect(hands.words.number).toMatch(/^The gap between the left hand’s share and the right’s/);
    }
  });
});

describe('what the number is said to be', () => {
  /** The words on a rule's number in a set of its own, with the globals given. */
  const number = (rule: Rule, globals?: Partial<Globals>) =>
    explainRule(rule, setOf([rule], globals)).number;
  const ngram = (attrs: Partial<Rule>) => made({ aggregate: 'percent_of_ngrams', ...attrs });
  const inPreset = (set: RuleSet, id: string) =>
    explainRule(set.rules.find((r) => r.id === id)!, set).number;

  it('is a percentage of the n-grams counted over: of the text’s pairs, of what was pressed', () => {
    expect(number(ngram({ ngram: { n: 2 } }))).toMatch(/^A percentage of the text’s pairs of keys/);
    expect(number(ngram({ ngram: { n: 2, skip: 1 } }))).toContain('with one key between them');
    expect(number(ngram({ ngram: { n: 2, skip: 2 } }))).toContain('with two keys between them');
    expect(number(ngram({ ngram: { n: 3 } }))).toBe('A percentage of all the trigrams pressed.');
    expect(number(ngram({ ngram: { n: 2, skip: [1] } }))).toContain('with one key between them');
    expect(number(ngram({ ngram: { n: 1 } }))).toBe(
      'A percentage of all the presses the analysis counts.',
    );
    expect(inPreset(layoutsDoc(), 'redirect')).toBe(
      'A percentage of typing trigrams, including direct thumb letters and spaces when Space is on. Layer and modifier actions break the sequence.',
    );
    expect(inPreset(layoutsDoc(), 'pinky_off')).toBe(
      'A percentage of the finger keys’ presses, no thumb or space among them.',
    );
    // A share of something else is not said to be of the fingers.
    const of = { hand_pattern: 'aba' } as const;
    expect(number(ngram({ ngram: { n: 3 }, aggregate_opts: { of } }))).toBe(
      'A percentage of the trigrams its rule counts over.',
    );
  });

  it('says how a rule weighs what it counts', () => {
    expect(inPreset(layoutsDoc(), 'fsb')).toContain(
      'Pairs of adjacent fingers count 1, the others 0.5.',
    );
    expect(inPreset(layoutsDoc(), 'sfb')).not.toContain('count 1');
    // Weights of the skips weigh what the share is of too, over pairs and not over keystrokes.
    expect(inPreset(layoutsDoc(), 'sfs_weighted')).toBe(
      'A percentage of the text’s pairs of keys with 1, 2 and 3 keys between them. Pairs with 1, 2 and 3 keys between them count 0.5, 0.25 and 0.125, in what is counted and in the total.',
    );
    expect(inPreset(cyanophage(), 'sfs_weighted')).toContain(
      'Pairs with 1, 2 and 3 keys between them count 0.5, 0.25 and 0.125.',
    );
    const weighted = catalog('sfs_weighted');
    expect(number(weighted, { skip_weights: [1, 0.5, 0] })).toContain('1, 0.5 and 0');
  });

  it('is a percentage of the characters, or of the keystrokes the set counts', () => {
    expect(inPreset(layoutsDoc(), 'sfb')).toBe(
      'A percentage of the characters typed, spaces left out.',
    );
    const rule = ngram({ ngram: { n: 2 }, aggregate: 'percent_of_keystrokes' });
    expect(number(rule)).toBe('A percentage of the text’s keystrokes, one for each character.');
    expect(inPreset(cyanophage(), 'sfb')).toBe(
      'A percentage of the text’s keystrokes: one for each character, those the layout cannot type included, and one for the space after each word.',
    );
  });

  it('counts, or counts for every hundred, where the rule does', () => {
    const rule = (attrs: Partial<Rule>) => number(ngram({ ngram: { n: 2 }, ...attrs }));
    expect(rule({ aggregate: 'count' })).toBe('How many pairs it counts in the text analyzed.');
    expect(rule({ aggregate: 'per100' })).toContain('100 characters typed');
    expect(rule({ aggregate: 'per100', aggregate_opts: { per: 'words' } })).toContain('100 words');
    expect(rule({ aggregate: 'per100', aggregate_opts: { per: 'keystrokes' } })).toContain(
      '100 presses',
    );
  });

  it('is a distance by the set’s model, in key widths where it is one', () => {
    const rule = catalog('sfb_distance');
    expect(number(rule)).toBe(
      'The distance between the two keys of each pair it counts, added up, for every 100 of the text’s pairs of keys. It is in key widths (U).',
    );
    expect(number(rule, { distance_model: 'manhattan' })).toContain('across plus up or down');
    expect(number(rule, { distance_model: 'squared' })).toContain('It is squared');
    expect(number({ ...rule, aggregate: 'mean_distance' })).toMatch(
      /^The average distance between the two keys of a pair it counts\./,
    );
    // Of three letters, two pairs, neither of one finger: nothing is added.
    expect(read(rule, 'sad').result.value).toBe(0);
    // A pair of both hands is counted with no distance, as one across the board has none.
    const any = made({ ngram: { n: 2 }, where: { same_key: false }, aggregate: 'mean_distance' });
    const across = read(any, 'dk');
    expect([across.result.items.length, across.result.value]).toEqual([1, 0]);
    expect(across.words.number).toContain('A pair with a key on each hand adds none');
    expect(number(rule)).not.toContain('each hand');
    expect(inPreset(layoutsDoc(), 'finger_speed')).toContain('count 0.5, 0.25 and 0.125, in');
  });

  it('is a gap between the parts the rule breaks its number into, whatever its name', () => {
    // Two presses of the left hand to one of the right, all in one row.
    const rule = made({ ngram: { n: 1 }, aggregate: 'per_row', breakdown_by: 'hand' });
    const { result, words } = read(rule, 'ffj');
    expect(result.value).toBeCloseTo(100 / 3);
    expect(words.number).toMatch(/^The gap between the most used hand and the least used/);
    expect(words.breakdown).toContain('The number is the gap between them');
    // The thumbs are left out of the columns' gap alone: here theirs is the least used row.
    const rows = { ...rule, aggregate: 'per_col', breakdown_by: 'row' } as Rule;
    expect(number(rows)).not.toContain('thumbs');
    const none = read(made({ ngram: { n: 1 }, aggregate: 'per_row' }), 'ffj');
    expect(none.result.value).toBeNull();
    expect(none.words.number).toContain('so it has no number');
  });

  it('is a gap for rows, columns and layers, the thumbs out of the columns’', () => {
    expect(inPreset(layoutsDoc(), 'row_usage')).toMatch(/^The gap between the most used row/);
    expect(inPreset(layoutsDoc(), 'layer_distribution')).toMatch(/most used layer and the least/);
    expect(inPreset(layoutsDoc(), 'column_usage')).toContain('Nor are the thumbs');
  });

  it('is the work of the fingers, by what the rule has it count', () => {
    expect(inPreset(layoutsDoc(), 'effort')).toBe(
      'The distance the fingers move for every 100 characters typed, spaces included. It is in key widths (U). Each press adds the way to its key, and 0.21 for going down. A combo counts as each of its keys. Full scissors, half scissors and lateral stretches add how far they pull two fingers apart, half to each. It counts for more on a finger slower than the fastest.',
    );
    const bare = { ...catalog('effort'), scale: 1, params: {} } as Rule;
    expect(number(bare)).toBe(
      'The distance the fingers move for each character typed, spaces included. It is in key widths (U). Each press adds the way to its key. A combo counts as each of its keys.',
    );
    expect(number(catalog('effort'), { untyped_in_keystrokes: true })).toContain(
      'and those the layout cannot type',
    );
    expect(explainRule(bare, setOf([bare])).counts).toBe(
      'The work of the fingers to type the text, which this rule set changes.',
    );
  });

  it('is a cost for each character, by the rule’s scale', () => {
    expect(inPreset(cyanophage(), 'effort')).toBe(
      'The cost of every key pressed, added up and divided by the characters typed, spaces included, and those the layout cannot type, times 577.',
    );
    expect(number(cyano('effort'))).not.toContain('cannot type');
    expect(number({ ...cyano('effort'), scale: 1 })).not.toContain('times');
    // Only what the rule counts costs: the left hand's `q`, and not the right's `p`.
    const left = { ...cyano('effort'), where: { hand: 'L' } } as Rule;
    const [half, all] = [left, cyano('effort')].map((rule) => read(rule, 'pq'));
    expect(half.result.value).toBeCloseTo((all.result.value as number) / 2);
    expect(half.words.number).toMatch(/^The cost of the keys it counts/);
    const pairs = { ...cyano('effort'), ngram: { n: 2 } } as Rule;
    expect(explainRule(pairs, setOf([pairs])).fingers).toContain('shares of the pairs, not of the');
  });

  it('is one number of the set over another, by the names the set gives them', () => {
    expect(inPreset(layoutsDoc(), 'in_out_ratio')).toBe('Inward rolls divided by Outward rolls.');
    const set = layoutsDoc();
    const renamed = set.rules.map((r) => (r.id === 'roll_in' ? { ...r, label: 'Rolls in' } : r));
    expect(inPreset({ ...set, rules: renamed }, 'in_out_ratio')).toBe(
      'Rolls in divided by Outward rolls.',
    );
    const without = set.rules.filter((r) => r.id !== 'roll_out');
    expect(inPreset({ ...set, rules: without }, 'in_out_ratio')).toContain('has no number');
  });

  it('is what each other source makes: runs, words, travel and every counter', () => {
    const of = (id: string) => inPreset(layoutsDoc(), id);
    expect(of('same_hand_runs')).toBe(
      'The average length of a run: how many keys one hand presses in a row.',
    );
    expect(number(made({ source: 'run', run: { by: 'layer' }, aggregate: 'histogram' }))).toContain(
      'one layer above the first',
    );
    expect(of('same_hand_strings')).toBe('How many there are for every 100 words of the text.');
    expect(of('hard_words')).toContain('divided by all the words of the text');
    expect(of('finger_travel')).toContain('divided by all the presses, the space bar’s included');
    expect(of('layer_taps_per_100')).toBe(
      'How many there are for every 100 characters typed, spaces left out.',
    );
    expect(of('one_shots_per_word')).toBe('How many there are for each word of the text.');
    expect(of('wasted_one_shots')).toContain('one-shot layers brought on');
    expect(of('adaptive_hit_rate')).toContain('presses of adaptive keys');
    for (const id of ['macro_usage', 'combo_usage'])
      expect(of(id), id).toBe('A percentage of all the presses, the space bar’s included.');
    expect(of('extra_keystrokes')).toContain('less one');
    for (const stat of ['hold_pct', 'repeat_pct'])
      expect(number(made({ source: 'stat', stat })), stat).toBe(of('macro_usage'));
    expect(number(made({ source: 'stat', stat: 'keystrokes' }))).toMatch(/^How many/);
  });

  it('is of travel from the last key pressed, or from home at each word, as the rule says', () => {
    const still = read(catalog('finger_travel'), 'q q');
    const home = read({ ...catalog('finger_travel'), travel_mode: 'reset_at_word' }, 'q q');
    expect(still.words.number).toContain('stays where it last pressed');
    // Both words' `q` is a reach from home, where the second is none from the first's.
    expect(home.result.value as number).toBeGreaterThan(still.result.value as number);
    expect(home.words.number).toContain('starts every word from its home key');
    expect(home.words.counts).not.toContain('last key');
  });
});

describe('what the list, the breakdown and the badge are said to be', () => {
  const of = (id: string, set: RuleSet = layoutsDoc()) =>
    explainRule(set.rules.find((r) => r.id === id)!, set);

  it('is of what the rule counts, not of all that is typed', () => {
    // Three presses of `e`, and one of `q`, which is off a pinky's home key.
    const { result, words } = read(catalog('pinky_off'), 'eeeq');
    expect(result.items.map((i) => i.label)).toEqual(['q']);
    expect(words.list).toMatch(/^The keys it counts most/);
  });

  it('is a list of shares of what is counted over, whatever the number is over', () => {
    expect(of('redirect').list).toBe(
      'The trigrams it counts most, each with its percentage of the same total.',
    );
    // Layouts Doc: `de` is a quarter of the four letters, as the number is.
    const doc = read(catalog('sfb'), 'deka');
    expect(doc.result.items[0].percent).toBe(25);
    expect(doc.words.list).toContain('of the same total');
    // Cyanophage-like: its item is one of three pairs, and its number over five keystrokes.
    const { rules, globals } = cyanophage();
    const sfb = rules.find((r) => r.id === 'sfb')!;
    const theirs = read(sfb, 'deka', { ...setOf([sfb]), globals });
    expect(theirs.result.value).toBe(20);
    expect(theirs.result.items[0].percent).toBeCloseTo(100 / 3);
    expect(theirs.words.list).toContain(
      'its percentage of the text’s pairs of keys, not of the keystrokes',
    );
  });

  it('says that a list is not of the effort, nor of the distance', () => {
    expect(explainRule(cyano('effort'), cyanophage()).list).toContain(
      'percentage of all the presses the analysis counts, not of the effort',
    );
    expect(of('effort').list).toBe(
      'The keys that take the most effort, each with its percentage of all of it.',
    );
    expect(of('sfb_distance').list).toContain('not of the distance');
  });

  it('is what each other source lists, and nothing for counters, travel and ratios', () => {
    expect(of('hard_words').list).toContain('each with that effort');
    expect(of('same_hand_runs').list).toContain('its share of the runs');
    expect(of('same_hand_strings').list).toContain('for every 100 words');
    for (const id of ['macro_usage', 'finger_travel', 'in_out_ratio']) {
      expect(of(id).list, id).toBeNull();
    }
  });

  it('is a breakdown by what the rule breaks its number down by, of the last press of a pair', () => {
    expect(of('row_usage').breakdown).toBe(
      'Each bar is a row’s share of the presses counted. The number is the gap between them.',
    );
    const kinds = made({ ngram: { n: 1 }, breakdown_by: 'key_kind' });
    expect(explainRule(kinds, setOf([kinds])).breakdown).toContain(
      'Each bar is a key kind’s share',
    );
    expect(of('column_usage').breakdown).toContain('The thumbs’ presses are apart, as Thumb');
    expect(of('layer_distribution').breakdown).toContain('a layer’s share');
    const pairs = made({ ngram: { n: 2 }, where: { same_hand: true }, breakdown_by: 'hand' });
    // The one pair starts on the home row and ends on the top one.
    const byRow = read({ ...pairs, where: undefined, breakdown_by: 'row' }, 'fr');
    expect(byRow.result.breakdown).toEqual({ 0: 100 });
    expect(byRow.words.breakdown).toBe(
      'Each bar is a row’s share of the pairs counted, by the row of the last press.',
    );
    expect(explainRule(pairs, setOf([pairs])).breakdown).toContain('by the hand of the last press');
    expect(of('sfb').breakdown).toBeNull();
  });

  it('is a breakdown in numbers, for runs and layer taps', () => {
    const runs = read(catalog('same_hand_runs'), 'sadk');
    expect(runs.result.breakdown).toEqual({ 1: 1, 3: 1 });
    expect(runs.words.breakdown).toContain('how many runs there are of each length');
    expect(of('layer_taps_per_100').breakdown).toContain('not of the layer taps');
    // Keys pressed from home move nothing: no finger has a bar, and the card writes the distances.
    const still = read(catalog('finger_travel'), 'asdf');
    expect(bars(still.result)).toEqual({});
    expect(Object.values(still.result.breakdown).every((d) => d === 0)).toBe(true);
    expect(still.words.breakdown).toContain('how far each finger moves');
    expect(of('macro_usage').breakdown).toBeNull();
  });

  it('is a badge better one way or the other, by the rule’s bands, and none without them', () => {
    expect(of('sfb').badge).toMatch(/^Lower is better\./);
    expect(of('rolls').badge).toMatch(/^Higher is better\./);
    expect(of('repeats').badge).toBeNull();
    // The engine reads bands with no direction as lower is better.
    const rule = made({ ngram: { n: 2 }, bands: { bounds: [1, 2] } });
    expect(explainRule(rule, setOf([rule])).badge).toMatch(/^Lower/);
  });
});

describe('what a metric is said to count', () => {
  const counts = (rule: Rule, set: RuleSet) => explainRule(rule, set).counts;

  it.each(allPresets().map((set) => [set.name, set] as const))(
    'is said for every rule of %s, by its description where it has one',
    (_name, set) => {
      for (const rule of set.rules) {
        const words = counts(rule, set);
        if (rule.description) expect(words, rule.id).toBe(rule.description);
        else expect(words, rule.id).toMatch(/^[A-Z].{15,}\.$/);
        expect(words, rule.id).not.toMatch(/match its rule|rule set changes/);
      }
    },
  );

  it('is the preset’s words for a rule a custom set leaves as it was', () => {
    const set = layoutsDoc();
    const lss = set.rules.find((r) => r.id === 'lss')!;
    const copy = { ...set, id: 'custom', name: 'Copy' };
    expect(counts(lss, copy)).toContain('2U');
    // Pairs crossing words, other bands, weights in the score or a label change none of them.
    const other = {
      ...copy,
      globals: { cross_word: 'bridge' as const },
      rules: [{ ...lss, bands: { bounds: [1] }, label: 'Stretches', score: { weight: 1 } }],
    };
    expect(counts(other.rules[0], other)).toBe(counts(lss, set));
  });

  it('is not the preset’s words once the rule, or a value they quote, is changed', () => {
    const set = layoutsDoc();
    const rule = (id: string) => set.rules.find((r) => r.id === id)!;
    const changed = 'The pairs that match its rule, which this rule set changes.';
    const sfb = { ...rule('sfb'), where: { same_hand: true } };
    expect(counts(sfb, { ...set, rules: [sfb] })).toBe(changed);
    const words = counts(rule('sfs_weighted'), { ...set, globals: { skip_weights: [1, 1, 1] } });
    expect(words).toBe(changed);
    for (const globals of [{ lsb_adjacent_u: 1.5 }, { lsb_semi_adjacent_u: 3 }])
      expect(counts(rule('lss'), { ...set, globals })).toBe(changed);
    expect(counts(rule('sfb_distance'), { ...set, globals: { distance_model: 'squared' } })).toBe(
      changed,
    );
    // A ratio of a changed rule is no longer that of the two the preset names.
    const rolls = set.rules.map((r) => (r.id === 'roll_in' ? { ...r, where: sfb.where } : r));
    expect(counts(rule('in_out_ratio'), { ...set, rules: rolls })).toBe(
      'One number over another, which this rule set changes.',
    );
  });

  it('is the other preset’s words, for a rule changed into its', () => {
    const lsb = cyanophage().rules.find((r) => r.id === 'lsb')!;
    // The definition is cyanophage's, the description left as the Layouts Doc's.
    const rule = { ...lsb, description: catalog('lsb').description };
    expect(counts(rule, { ...layoutsDoc(), rules: [rule] })).toBe(lsb.description);
  });

  it('is a rule’s own description, where it has one', () => {
    const own = { ...catalog('sfb'), where: { same_hand: true }, description: 'Mine.' };
    expect(counts(own, setOf([own]))).toBe('Mine.');
  });

  it('is what its rule reads, and not the description the Composer gives every rule', () => {
    const rule = made({ ngram: { n: 2 }, where: { hand: 'L' }, description: COMPOSED_DESCRIPTION });
    expect(counts(rule, setOf([rule]))).toBe('The pairs that match its rule.');
  });

  it('is what its rule reads, for one composed with no description', () => {
    const of = (attrs: Partial<Rule>) => counts(made(attrs), setOf([made(attrs)]));
    expect(of({ ngram: { n: 3 }, where: { hand_pattern: 'aba' } })).toBe(
      'The trigrams that match its rule.',
    );
    expect(of({ ngram: { n: 1 } })).toBe('All the presses the analysis counts.');
    expect(of({ ngram: { n: 1 }, breakdown_by: 'row' })).toBe(
      'All the presses the analysis counts, by row.',
    );
    expect(of({ ngram: { n: 2 } })).toBe('All the pairs the analysis counts.');
    expect(of({ ngram: { n: 2, skip: [1] }, aggregate: 'percent_of_ngrams' })).not.toContain(
      '1 keys',
    );
    // Strings under four keys are never kept, whatever the rule asks for.
    const strings = { source: 'run', aggregate: 'top_strings', run: { min_len: 3 } } as const;
    expect(read(made(strings), 'sad').result.items).toEqual([]);
    expect(of(strings)).toContain('4 keys or more');
    expect(of({ ...strings, run: { min_len: 6 } })).toContain('6 keys or more');
    expect(of({ source: 'stat', stat: 'hold_pct' })).toContain('held down');
    expect(of({ source: 'word', min_length: 6 })).toContain('6 characters or more');
  });
});
