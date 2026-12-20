import { describe, expect, it } from 'vitest';
import { analyze, type Report } from '../analysis/analyze.js';
import { analysisRun, DEFAULT_SETTINGS, loadText } from '../analysis/settings.js';
import { nodeCorpusLoader } from '../corpus/node-loader.js';
import { corporaRoot } from '../golden/paths.js';
import type { Binding, Layout } from '../layout/types.js';
import type { Universe } from '../presses/press-log.js';
import { evaluateFocus } from './engine.js';
import { cyanophage, layoutsDoc } from './presets.js';
import { ruleSetFromJson, ruleSetToJson } from './serialize.js';
import type { RuleSet } from './types.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/**
 * Minimized PolyGLoT-2t report: C is a base-only chord of T and the space/Shift thumb.
 * E is a second key of that thumb; A is on an unrelated finger. Z is another chord of T.
 * The rest of the alphabet has one direct producer each so the news corpus can be typed
 * without a competing way to produce C or T. This is a test fixture, not a bundled layout.
 */
function board(): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Combo SFB regression',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0', shift: { key: 'L0', kind: 'hold' } },
    repeatPolicy: { doubledLetters: 'tapTwice' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: { kind: 'hold_tap', tap: kp(' '), hold: { kind: 'mod', mod: 'LSHIFT' } },
          L1: kp('e'),
          R0: { kind: 'mod', mod: 'LSHIFT' },
          LHI: kp('t'),
          RHI: kp('a'),
          LTP: kp('b'),
          LTR: kp('f'),
          LTM: kp('g'),
          LTI: kp('d'),
          LTC: kp('h'),
          LHP: kp('p'),
          LHR: kp('r'),
          LHM: kp('s'),
          LHC: kp('j'),
          LBP: kp('k'),
          LBR: kp('l'),
          LBM: kp('m'),
          LBI: kp('n'),
          LBC: kp('v'),
          RTP: kp('o'),
          RTR: kp('i'),
          RTM: kp('u'),
          RTI: kp('w'),
          RTC: kp('x'),
          RHP: kp('y'),
          RHR: kp('q'),
          RHM: kp(','),
          RHC: kp('.'),
        },
      },
    ],
    combos: [
      { id: 'c', keys: ['LHI', 'L0'], binding: kp('c'), layers: ['base'], role: 'typing' },
      { id: 'z', keys: ['LHI', 'RHI'], binding: kp('z'), layers: ['base'], role: 'typing' },
    ],
  };
}

const universes = ['no_space', 'with_space'] as const;

function run(
  text: string,
  preset: RuleSet,
  universe: Universe,
  caseMode: 'fold' | 'model' = 'fold',
) {
  return analyze(board(), text, {
    caseMode,
    ruleSet: { ...preset, globals: { ...preset.globals, universe } },
  });
}

function result(report: Report, id: string) {
  const rule = report.results.find((r) => r.id === id);
  if (!rule) throw new Error(`Missing rule ${id}`);
  return rule;
}

function items(report: Report, id: string) {
  return result(report, id).items.map(({ label, count }) => [label, count]);
}

/** Read the physical bigram table, independently of the rule engine and top-item limit. */
function physicalPairs(report: Report, universe: Universe) {
  const log = report.simulation.presses;
  const table = log.ngrams(universe, 'bigram');
  const counts = new Map<string, number>();
  for (let i = 0; i < table.size; i++) {
    const a = log.presses[table.ids[2 * i]];
    const b = log.presses[table.ids[2 * i + 1]];
    const label = a.label + b.label;
    counts.set(label, (counts.get(label) ?? 0) + table.counts[i]);
  }
  return counts;
}

describe.each([
  { name: 'Layouts Doc', preset: layoutsDoc },
  { name: 'cyanophage-like', preset: cyanophage },
])('$name combo SFB regression', ({ preset }) => {
  describe.each(universes)('%s', (universe) => {
    it.each([
      ['ct', false, true],
      ['tc', false, true],
      ['cd', true, false],
      ['dc', true, false],
      ['ce', true, false],
      ['ec', true, false],
      ['tt', false, true],
      ['cc', false, true],
      ['ca', false, false],
      ['ac', false, false],
      ['cz', false, false],
      ['zc', false, false],
    ] as const)('classifies %s without conflating chords and repeats', (text, sfb, repeated) => {
      const report = run(text, preset(), universe);
      expect(report.coverage.unproducible.size).toBe(0);
      expect(report.stats.keystrokes).toBe(2);
      expect([...physicalPairs(report, universe)]).toEqual([[text, 1]]);
      expect(items(report, 'sfb')).toEqual(sfb ? [[text, 1]] : []);
      expect(items(report, 'repeats')).toEqual(repeated ? [[text, 1]] : []);

      const sfbDenominator = preset().id === 'cyanophage' && universe === 'no_space' ? 3 : 2;
      const repeatDenominator = preset().id === 'cyanophage' ? sfbDenominator : 1;
      expect(result(report, 'sfb').value).toBeCloseTo(sfb ? 100 / sfbDenominator : 0, 9);
      expect(result(report, 'repeats').value).toBeCloseTo(
        repeated ? 100 / repeatDenominator : 0,
        9,
      );

      if (sfb) {
        // The actual T key participates through the chord even when the other press is E.
        const key = report.compiled.keyIndex.get('LHI')!;
        const focus = evaluateFocus(report.simulation, report.compiled, report.ruleSet, {
          key,
          layer: 0,
        });
        const rule = focus.rules.find((r) => r.id === 'sfb');
        expect(rule?.count).toBe(1);
        expect(rule?.items.map(({ label, count }) => [label, count])).toEqual([[text, 1]]);
      }
    });

    it.each(['ct', 'tc', 'ce', 'ec'])(
      'keeps lowercase %s when Shift modeling is enabled',
      (text) => {
        const report = run(text, preset(), universe, 'model');
        expect([...physicalPairs(report, universe)]).toEqual([[text, 1]]);
        expect(items(report, 'sfb')).toEqual(text.includes('t') ? [] : [[text, 1]]);
        expect(items(report, 'repeats')).toEqual(text.includes('t') ? [[text, 1]] : []);
      },
    );

    it.each([
      ['c t', 'c␣'],
      ['t c', '␣c'],
    ])('filters actual spaces without bridging words: %s', (text, spacePair) => {
      const report = run(text, preset(), universe);
      const pairs = physicalPairs(report, universe);
      expect(pairs.has('ct')).toBe(false);
      expect(pairs.has('tc')).toBe(false);
      expect(items(report, 'sfb')).toEqual([]);
      expect(items(report, 'repeats')).toEqual(universe === 'with_space' ? [[spacePair, 1]] : []);
      expect(pairs.has(spacePair)).toBe(universe === 'with_space');
      expect(report.stats.chords).toBe(1);
    });
  });
});

describe('capitals typed through the combo', () => {
  it('counts the capital next to T as a repeated physical key', () => {
    const report = run('Ct', layoutsDoc(), 'no_space', 'model');
    expect(report.coverage.unproducible.size).toBe(0);
    expect(items(report, 'sfb')).toEqual([]);
    expect(items(report, 'repeats')).toContainEqual(['Ct', 1]);
  });

  it('counts the Shift press between T and a capital as its own press', () => {
    const report = run('tC', layoutsDoc(), 'no_space', 'model');
    expect(items(report, 'sfb')).toEqual([]);
    expect(items(report, 'sfs')).toEqual([]);
  });
});

/** One rule's result for a text typed on the fixture. */
const attribution = (
  text: string,
  id: string,
  rules: RuleSet = layoutsDoc(),
  universe: Universe = 'no_space',
) => result(run(text, rules, universe), id);

describe('Total Hand Balance', () => {
  it.each([
    [50, 'even', 'good'],
    [55, 'even', 'good'],
    [56, 'leans', 'ok'],
    [60, 'leans', 'ok'],
    [61, 'heavy', 'bad'],
    [100, 'heavy', 'bad'],
  ] as const)('rates a busier hand at %i percent as %s', (share, label, quality) => {
    for (const preset of [layoutsDoc(), cyanophage()]) {
      for (const left of [share, 100 - share]) {
        const text = 't'.repeat(left) + 'a'.repeat(100 - left);
        const total = attribution(text, 'total_hand_balance', preset);
        expect(total.value).toBe(2 * share - 100);
        expect(total.band).toMatchObject({ label, quality });
      }
    }
  });

  it('leaves an empty press stream unrated', () => {
    const total = attribution('', 'total_hand_balance');
    expect(total.value).toBeNull();
    expect(total.band.quality).toBe('neutral');
  });

  it('counts thumb letters and includes the space thumb only with Space enabled', () => {
    for (const preset of [layoutsDoc(), cyanophage()]) {
      const read = (universe: Universe) =>
        attribution('e a', 'total_hand_balance', preset, universe);
      expect(read('no_space').per_hand).toEqual({ L: 50, R: 50 });
      expect(read('with_space').per_hand.L).toBeCloseTo(200 / 3, 9);
      expect(read('with_space').per_hand.R).toBeCloseTo(100 / 3, 9);
    }
  });

  it('counts each combo once and splits a two-handed combo evenly after export and import', () => {
    const parsed = ruleSetFromJson(ruleSetToJson(layoutsDoc()));
    if (!parsed.ok) throw new Error(parsed.error);
    const preset = parsed.ruleSet;
    expect(attribution('cz', 'total_hand_balance', preset).per_hand).toEqual({ L: 75, R: 25 });
  });
});

describe('same-finger attribution', () => {
  // A chord's other fingers take no part in a same-finger pair, whichever press the chord is.
  it.each([
    ['ce', 'LT'],
    ['ec', 'LT'],
    ['cd', 'LI'],
    ['dc', 'LI'],
  ])('credits only the shared finger: %s', (text, finger) => {
    for (const id of ['sfb', 'sfb_distance']) {
      expect(attribution(text, id).per_finger).toEqual({ [finger]: 100 });
      expect(attribution(text, id).per_hand).toEqual({ L: 100 });
    }
  });

  // Only one pair of each text shares a finger: C and the space bar, on the left thumb.
  it.each(['c t', 't c'])('credits the thumb alone for a space beside the combo: %s', (text) => {
    expect(attribution(text, 'repeats', layoutsDoc(), 'with_space').per_finger).toEqual({
      LT: 100,
    });
  });

  // Z is T and the right index: its own hands are both, but the shared finger is on the left.
  it.each(['tz', 'zt'])('gives a chord across hands to the shared finger’s hand: %s', (text) => {
    expect(attribution(text, 'repeats').per_finger).toEqual({ LI: 100 });
    expect(attribution(text, 'repeats').per_hand).toEqual({ L: 100 });
  });

  it.each([
    ['dac', 'LI'],
    ['cad', 'LI'],
    ['eac', 'LT'],
    ['cae', 'LT'],
  ])('does the same across a skipped key: %s', (text, finger) => {
    for (const id of ['sfs', 'sfs_weighted', 'finger_speed'])
      expect(attribution(text, id).per_finger).toEqual({ [finger]: 100 });
  });

  it('reads the fingers from any rule that asks for one finger, not from its id', () => {
    const custom: RuleSet = {
      globals: {},
      rules: [
        {
          id: 'mine',
          ngram: { n: 2 },
          where: { all: [{ all: [{ same_finger: true }] }, { same_key: false }] },
          aggregate: 'count',
        },
        {
          id: 'either',
          ngram: { n: 2 },
          where: { any: [{ same_finger: true }, { all: [{ same_finger: true }] }] },
          aggregate: 'count',
        },
        {
          id: 'maybe',
          ngram: { n: 2 },
          where: { any: [{ same_finger: true }, { same_hand: true }] },
          aggregate: 'count',
        },
      ],
    };
    expect(attribution('dc', 'mine', custom).per_finger).toEqual({ LI: 100 });
    expect(attribution('dc', 'either', custom).per_finger).toEqual({ LI: 100 });
    // A pair that need not share a finger keeps the last press's fingers.
    expect(attribution('tc', 'maybe', custom).per_finger).toEqual({ LI: 50, LT: 50 });
  });

  it('leaves every other rule crediting the last press', () => {
    const custom: RuleSet = {
      globals: {},
      rules: [
        { id: 'pairs', ngram: { n: 2 }, aggregate: 'count' },
        { id: 'usage', ngram: { n: 1 }, aggregate: 'per_finger' },
      ],
    };
    expect(attribution('tc', 'pairs', custom).per_finger).toEqual({ LI: 50, LT: 50 });
    expect(attribution('tz', 'pairs', custom).per_hand).toEqual({});
    expect(attribution('tc', 'usage', custom).per_finger).toEqual({ LI: 75, LT: 25 });
  });

  it('keeps a chord’s share of each key split between its members', () => {
    const report = run('tc', layoutsDoc(), 'no_space');
    const key = (id: string) => report.compiled.keyIndex.get(id)!;
    expect(result(report, 'repeats').per_key).toEqual({ [key('LHI')]: 0.75, [key('L0')]: 0.25 });
  });
});

/**
 * The reporter's published layout (community `polyglot-2t`), cut down: C is a key of the left thumb,
 * not a combo, the one combo shares that key, and the space bar is the thumb's other key.
 */
function published(): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Thumb C regression',
    hostLocale: 'symbols',
    geometry: { preset: '3x6+3' },
    keys: { space: 'L0' },
    layers: [{ id: 'base', bindings: { L0: kp(' '), L1: kp('c'), LHI: kp('t'), RBR: kp(',') } }],
    combos: [{ id: 's', keys: ['RBR', 'L1'], binding: kp(';'), layers: ['base'], role: 'typing' }],
  };
}

describe.each(universes)('C on a thumb key that a combo shares, %s', (universe) => {
  const sfb = (text: string) => {
    const preset = layoutsDoc();
    const report = analyze(published(), text, {
      ruleSet: { ...preset, globals: { ...preset.globals, universe } },
    });
    expect(report.coverage.unproducible.size).toBe(0);
    return items(report, 'sfb');
  };

  it.each(['c;', ';c'])('excludes %s, the thumb repeating its physical key, from SFB', (text) => {
    expect(sfb(text)).toEqual([]);
  });

  it.each(['ct', 'tc'])('does not count %s, a thumb and an index finger', (text) => {
    expect(sfb(text)).toEqual([]);
  });

  // The space bar is the other left thumb key: its pairs show only with the Space switch on.
  it.each([
    ['c t', 'c␣'],
    ['t c', '␣c'],
  ])('counts the pair with the space in %s only with space counted', (text, pair) => {
    expect(sfb(text)).toEqual(universe === 'with_space' ? [[pair, 1]] : []);
  });
});

it('counts CT and TC as repeated keys in the default Portuguese news sample', async () => {
  const settings = { ...DEFAULT_SETTINGS, corpus: 'pt-br-general', rules: layoutsDoc() };
  const loader = nodeCorpusLoader(corporaRoot());
  const { stream, options } = analysisRun(
    settings,
    await loadText(settings, (id) => loader.load(id)),
  );

  // Count adjacent letters in exactly the same 100,000 non-space input symbols, independently
  // of the simulator. Do not pin counts to a particular revision of the shipped news corpus.
  const expected = new Map([
    ['ct', 0],
    ['tc', 0],
  ]);
  let prev = '';
  let symbols = 0;
  for (const ch of stream) {
    if (symbols >= settings.sample) break;
    if (ch !== ' ') symbols++;
    const pair = prev + ch;
    if (expected.has(pair)) expected.set(pair, expected.get(pair)! + 1);
    prev = ch;
  }

  const report = analyze(board(), stream, options);
  const pairs = physicalPairs(report, 'no_space');
  const key = report.compiled.keyIndex.get('LHI')!;
  const focus = evaluateFocus(
    report.simulation,
    report.compiled,
    report.ruleSet,
    { key, layer: 0 },
    { limit: 1000 },
  );
  const sfbs = focus.rules.find((r) => r.id === 'sfb')?.items ?? [];
  const repeats = focus.rules.find((r) => r.id === 'repeats')?.items ?? [];
  for (const [label, count] of expected) {
    expect(count, label).toBeGreaterThan(0);
    expect(pairs.get(label), label).toBe(count);
    expect(
      sfbs.some((item) => item.label === label),
      label,
    ).toBe(false);
    expect(repeats.find((item) => item.label === label)?.count, label).toBe(count);
  }
}, 60_000);

/** Both H and R already have direct keys, as in the two screenshots in #317. */
function redundantCombo(symbol: 'h' | 'r'): Layout {
  const layout = board();
  const bindings = layout.layers[0].bindings;
  bindings.RHI = kp('h');
  bindings.RHM = kp('a');
  bindings.LTC = { kind: 'none' };
  layout.combos = [
    ...(layout.combos ?? []),
    { id: 'redundant', keys: ['RHI', 'RHM'], binding: kp(symbol), role: 'typing' },
  ];
  return layout;
}

describe('redundant typing combo (#317)', () => {
  it.each(['fold', 'model'] as const)(
    'does not replace either direct key in %s mode',
    (caseMode) => {
      for (const symbol of ['h', 'r'] as const) {
        const report = analyze(redundantCombo(symbol), 'har rah', {
          caseMode,
          ruleSet: layoutsDoc(),
        });
        expect(report.coverage.unproducible.size).toBe(0);
        expect(report.stats.chords).toBe(0);
        expect([...physicalPairs(report, 'no_space')]).toEqual([
          ['ha', 1],
          ['ar', 1],
          ['ra', 1],
          ['ah', 1],
        ]);
      }
    },
  );

  it.each(['en-general', 'pt-br-general'])(
    'retargeting an unused redundant combo leaves SFB, SFS and Effort unchanged on %s',
    async (corpus) => {
      const settings = { ...DEFAULT_SETTINGS, corpus, rules: layoutsDoc() };
      const loader = nodeCorpusLoader(corporaRoot());
      const { stream, options } = analysisRun(
        settings,
        await loadText(settings, (id) => loader.load(id)),
      );
      const h = analyze(redundantCombo('h'), stream, options);
      const r = analyze(redundantCombo('r'), stream, options);
      expect([...physicalPairs(h, 'no_space')]).toEqual([...physicalPairs(r, 'no_space')]);
      for (const id of ['sfb', 'sfs', 'effort']) {
        expect(result(h, id)).toEqual(result(r, id));
      }
      expect(h.stats.chords).toBe(r.stats.chords);
      const pos = h.compiled.combos.find((c) => c.id === 'redundant')?.pos;
      expect(pos).toBeDefined();
      expect(h.simulation.presses.presses.some((p) => p.pos === pos)).toBe(false);
      expect(r.simulation.presses.presses.some((p) => p.pos === pos)).toBe(false);
    },
    60_000,
  );
});

/** Reporter screenshot (#319): T + H types C, with H and F on the right index. */
const reporter: Layout = {
  format: 'layerbench/layout@1',
  name: 'Cross-hand C regression',
  hostLocale: 'symbols',
  geometry: { preset: '3x6+3' },
  keys: { space: 'L0' },
  layers: [
    {
      id: 'base',
      bindings: {
        L0: kp(' '),
        LHI: kp('t'),
        RHI: kp('h'),
        RHM: kp('a'),
        RHR: kp('i'),
        RHP: kp('o'),
        RBI: kp('f'),
        RTI: kp('y'),
      },
    },
  ],
  combos: [
    { id: 'c', keys: ['LHI', 'RHI'], binding: kp('c'), layers: ['base'], role: 'typing' },
    { id: 'z', keys: ['LHI', 'RTI'], binding: kp('z'), layers: ['base'], role: 'typing' },
  ],
};

describe.each([layoutsDoc, cyanophage])('reported T+H combo', (preset) => {
  describe.each(universes)('%s', (universe) => {
    const analyzeText = (text: string) => {
      const rules = preset();
      const report = analyze(reporter, text, {
        caseMode: 'fold',
        ruleSet: { ...rules, globals: { ...rules.globals, universe } },
      });
      expect(report.coverage.unproducible.size).toBe(0);
      return report;
    };

    it.each(['ch', 'hc', 'ct', 'tc', 'cc'])('counts %s once as a repeat', (text) => {
      const report = analyzeText(text);
      expect(items(report, 'sfb')).toEqual([]);
      expect(items(report, 'repeats')).toEqual([[text, 1]]);
      expect(result(report, 'repeats').items[0].distance).toBe(text === 'cc' ? null : 0);
      if (text.includes('h')) {
        expect(result(report, 'repeats').per_finger).toEqual({ RI: 100 });
        const key = report.compiled.keyIndex.get('RHI')!;
        const focus = evaluateFocus(report.simulation, report.compiled, report.ruleSet, {
          key,
          layer: 0,
        });
        expect(focus.rules.find((rule) => rule.id === 'sfb')).toBeUndefined();
        expect(focus.rules.find((rule) => rule.id === 'repeats')?.count).toBe(1);
      }
    });

    it.each(['cf', 'fc'])('counts movement %s using the H and F positions', (text) => {
      const report = analyzeText(text);
      expect(items(report, 'sfb')).toEqual([[text, 1]]);
      expect(items(report, 'repeats')).toEqual([]);
      const key = (id: string) => report.compiled.keys[report.compiled.keyIndex.get(id)!];
      const h = key('RHI');
      const f = key('RBI');
      expect(result(report, 'sfb').items[0].distance).toBeCloseTo(Math.hypot(h.x - f.x, h.y - f.y));
      expect(result(report, 'sfb').per_finger).toEqual({ RI: 100 });
      expect(items(report, 'sfb_2u')).toEqual([]);
    });

    it.each(['zf', 'fz'])('measures two-row movement %s from the top-row member', (text) => {
      const report = analyzeText(text);
      expect(items(report, 'sfb')).toEqual([[text, 1]]);
      expect(items(report, 'sfb_2u')).toEqual([[text, 1]]);
    });

    it.each(['ca', 'ac', 'CAIO', 'cz', 'zc'])('does not invent an SFB or repeat in %s', (text) => {
      const report = analyzeText(text.toLowerCase());
      expect(items(report, 'sfb')).toEqual([]);
      expect(items(report, 'repeats')).toEqual([]);
    });

    it.each(['cah', 'hac'])('excludes a repeated member from SFS in %s', (text) => {
      const report = analyzeText(text);
      for (const id of ['sfs', 'sfs_weighted', 'finger_speed']) {
        expect(items(report, id)).toEqual([]);
      }
    });

    it.each(['caf', 'fac'])('keeps real skip movement in %s', (text) => {
      const report = analyzeText(text);
      expect(items(report, 'sfs')).toHaveLength(1);
      expect(result(report, 'finger_speed').items[0].distance).toBeGreaterThan(0);
    });
  });
});
