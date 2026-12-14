import { describe, expect, it } from 'vitest';
import { analyze, type Report } from '../analysis/analyze.js';
import { analysisRun, DEFAULT_SETTINGS, loadText } from '../analysis/settings.js';
import { nodeCorpusLoader } from '../corpus/node-loader.js';
import { corporaRoot } from '../golden/paths.js';
import type { Binding, Layout } from '../layout/types.js';
import type { Universe } from '../presses/press-log.js';
import { evaluateFocus } from './engine.js';
import { cyanophage, layoutsDoc } from './presets.js';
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

function run(text: string, preset: RuleSet, universe: Universe, caseMode: 'fold' | 'model' = 'fold') {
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
      ['ct', true, false],
      ['tc', true, false],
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

    it.each(['ct', 'tc', 'ce', 'ec'])('keeps lowercase %s when Shift modeling is enabled', (text) => {
      const report = run(text, preset(), universe, 'model');
      expect([...physicalPairs(report, universe)]).toEqual([[text, 1]]);
      expect(items(report, 'sfb')).toEqual([[text, 1]]);
    });

    it.each([
      ['c t', 'c␣'],
      ['t c', '␣c'],
    ])('filters actual spaces without bridging words: %s', (text, spacePair) => {
      const report = run(text, preset(), universe);
      const pairs = physicalPairs(report, universe);
      expect(pairs.has('ct')).toBe(false);
      expect(pairs.has('tc')).toBe(false);
      expect(items(report, 'sfb')).toEqual(universe === 'with_space' ? [[spacePair, 1]] : []);
      expect(pairs.has(spacePair)).toBe(universe === 'with_space');
      expect(report.stats.chords).toBe(1);
    });
  });
});

describe('SFB attribution', () => {
  it.each([
    ['ct', 'LI'],
    ['ce', 'LT'],
  ])('credits the shared finger when a chord comes first: %s', (text, finger) => {
    expect(result(run(text, layoutsDoc(), 'no_space'), 'sfb').per_finger).toEqual({
      [finger]: 100,
    });
  });

  // #311: Known breakdown defect, separate from the SFB count. The engine currently credits
  // every finger of the last event. An unexpected pass forces removal of the expected-failure
  // marker when shared-finger attribution is corrected.
  it.fails('credits only the shared index finger when a chord comes last', () => {
    expect(result(run('tc', layoutsDoc(), 'no_space'), 'sfb').per_finger).toEqual({ LI: 100 });
  });

  it.fails('credits only the shared thumb when a chord comes last', () => {
    expect(result(run('ec', layoutsDoc(), 'no_space'), 'sfb').per_finger).toEqual({ LT: 100 });
  });
});

it('counts CT and TC in the default Portuguese news sample', async () => {
  const settings = { ...DEFAULT_SETTINGS, corpus: 'pt-br-general', rules: layoutsDoc() };
  const loader = nodeCorpusLoader(corporaRoot());
  const { stream, options } = analysisRun(settings, await loadText(settings, (id) => loader.load(id)));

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
    expect(sfbs.find((item) => item.label === label)?.count, label).toBe(count);
    expect(repeats.some((item) => item.label === label), label).toBe(false);
  }
}, 60_000);
