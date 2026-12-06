import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { normalizeText } from '../corpus/normalize.js';
import { eighteenKeys } from '../fixtures/boards.js';
import { FIXTURE_EN, FIXTURE_PT } from '../fixtures/index.js';
import { importTextLayout } from '../layout/text.js';
import type { Layout } from '../layout/types.js';
import { bundledLayout } from '../layouts/index.js';
import { classifyBand } from './bands.js';
import { cyanophage, layoutsDoc } from './presets.js';
import type { Bands, Rule, RuleSet } from './types.js';

/**
 * The rulers of the summary's numbers the Layouts Doc gives none for, or LayerBench drew: HSB,
 * Onehand and Layer taps (docs/research/hsb-onehand-layer-taps-bands.md), and FSB
 * (docs/research/fsb-bands.md). The values are the ones
 * the engine reads for bundled layouts on English news, the Library's settings; the tests pin the
 * band each falls in, not the corpus run.
 */
const OPTS = { caseMode: 'fold' } as const;
const PRESETS: [string, () => RuleSet][] = [
  ['Layouts Doc', layoutsDoc],
  ['cyanophage-like', cyanophage],
];

const rulerOf = (set: RuleSet, id: string): Bands | null | undefined =>
  set.rules.find((r) => r.id === id)?.bands;

/** Where a value falls on a rule's ruler: its band's name and quality. */
function rated(set: RuleSet, id: string, value: number) {
  const { label, quality } = classifyBand(value, rulerOf(set, id));
  return { label, quality };
}

describe.each(PRESETS)('HSB in the %s rule set', (_name, preset) => {
  it('is rated on the Doc’s scissors ruler carried to half scissors, lower is better', () => {
    const set = preset();
    expect(rulerOf(set, 'hsb')).toEqual({
      direction: 'lower_is_better',
      bounds: [2.03, 2.51, 2.9, 3.82, 4.65, 4.98, 5.5],
    });
    // Graphite, Magic Sturdy, Qwerty and Magic Romak, Romak and Colemak-DH, past the last bound.
    expect(rated(set, 'hsb', 2.24)).toEqual({ label: 'very_low', quality: 'good' });
    expect(rated(set, 'hsb', 3.08)).toEqual({ label: 'mid_low', quality: 'ok' });
    expect(rated(set, 'hsb', 4.75)).toEqual({ label: 'mid_high', quality: 'bad' });
    expect(rated(set, 'hsb', 4.92)).toEqual({ label: 'mid_high', quality: 'bad' });
    expect(rated(set, 'hsb', 5.26)).toEqual({ label: 'high', quality: 'bad' });
    expect(rated(set, 'hsb', 5.3)).toEqual({ label: 'high', quality: 'bad' });
    expect(rated(set, 'hsb', 5.6)).toEqual({ label: 'very_high', quality: 'bad' });
  });

  it('reaches the report: the HSB result carries the band its value falls in', () => {
    const set = preset();
    const report = analyze(eighteenKeys(), normalizeText(FIXTURE_EN, OPTS), {
      ...OPTS,
      ruleSet: set,
    });
    const hsb = report.results.find((r) => r.id === 'hsb')!;
    expect(hsb.value).toBeTypeOf('number');
    expect(hsb.band.label).not.toBeNull();
    expect(hsb.band).toEqual(classifyBand(hsb.value, rulerOf(set, 'hsb')));
  });
});

/**
 * FSB (docs/research/fsb-bands.md): the Doc's scissors row (§13.4) is drawn on keysolve-web's count,
 * which neither rule set's `fsb` is, so each set carries the row to its own count by place among
 * keysolve-web's 346 thirty-key layouts.
 */
describe('FSB', () => {
  it('is rated in the Layouts Doc set on the Doc’s scissors row carried to its count by place', () => {
    const set = layoutsDoc();
    expect(rulerOf(set, 'fsb')).toEqual({
      direction: 'lower_is_better',
      bounds: [0.043, 0.086, 0.153, 0.223, 0.296, 0.355, 0.443],
    });
    // Magic Romak, Graphite, Colemak-DH, Romak and Qwerty, which the Doc's row itself would rate
    // min, very low, low, mid low and very high.
    expect(rated(set, 'fsb', 0.056)).toEqual({ label: 'very_low', quality: 'good' });
    expect(rated(set, 'fsb', 0.129)).toEqual({ label: 'low', quality: 'good' });
    expect(rated(set, 'fsb', 0.216)).toEqual({ label: 'mid_low', quality: 'ok' });
    expect(rated(set, 'fsb', 0.271)).toEqual({ label: 'mid', quality: 'ok' });
    expect(rated(set, 'fsb', 0.884)).toEqual({ label: 'very_high', quality: 'bad' });
  });

  it('is rated in the cyanophage-like set on its own ruler, drawn the same way on the playground’s scissors', () => {
    const set = cyanophage();
    expect(rulerOf(set, 'fsb')).toEqual({
      direction: 'lower_is_better',
      bounds: [0.097, 0.168, 0.29, 0.436, 0.587, 0.696, 0.876],
    });
    expect(rulerOf(set, 'fsb')).not.toEqual(rulerOf(layoutsDoc(), 'fsb'));
    // Colemak-DH, Graphite, Romak, Magic Romak and Qwerty, as the playground counts their scissors.
    expect(rated(set, 'fsb', 0.17)).toEqual({ label: 'low', quality: 'good' });
    expect(rated(set, 'fsb', 0.488)).toEqual({ label: 'mid', quality: 'ok' });
    expect(rated(set, 'fsb', 0.646)).toEqual({ label: 'mid_high', quality: 'bad' });
    expect(rated(set, 'fsb', 0.69)).toEqual({ label: 'mid_high', quality: 'bad' });
    expect(rated(set, 'fsb', 1.373)).toEqual({ label: 'very_high', quality: 'bad' });
  });

  /** Qwerty on 3x5+2 from its definition, a space bar alone on the thumbs. */
  const qwerty = () =>
    importTextLayout(
      'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /\nspace',
      '3x5+2',
    ).layout;
  const fsbOf = (layout: Layout, text: string, set: RuleSet) =>
    analyze(layout, normalizeText(text, OPTS), { ...OPTS, ruleSet: set }).results.find(
      (r) => r.id === 'fsb',
    )!;

  // Each report's value falls where the three rulers disagree, so only the set's own gives its band.
  it('reaches the report in the Layouts Doc set: Qwerty on Portuguese takes its ruler’s band', () => {
    // 0.263 is mid here, where the cyanophage-like ruler says low and the Doc's row mid low.
    const fsb = fsbOf(qwerty(), FIXTURE_PT, layoutsDoc());
    expect(fsb.value as number).toBeCloseTo(0.263, 2);
    expect(fsb.band).toMatchObject({ label: 'mid', quality: 'ok' });
  });

  it('reaches the report in the cyanophage-like set: Romak on English takes its own ruler’s band', () => {
    // 0.75 is high here, where the Layouts Doc set's ruler and the Doc's row both say very high.
    const fsb = fsbOf(bundledLayout('romak')!, FIXTURE_EN, cyanophage());
    expect(fsb.value as number).toBeCloseTo(0.75, 2);
    expect(fsb.band).toMatchObject({ label: 'high', quality: 'bad' });
  });
});

/** Qwerty on 3x5+2 with ç on a thumb, as the engine's tests build it. */
const thumbLetterQwerty = () =>
  importTextLayout(
    'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /\nç space',
    '3x5+2',
  ).layout;

/** Every result of a rule set on a layout and text, by id. */
function readAll(layout: ReturnType<typeof eighteenKeys>, text: string, set: RuleSet) {
  const report = analyze(layout, normalizeText(text, OPTS), { ...OPTS, ruleSet: set });
  return (id: string) => report.results.find((r) => r.id === id)!;
}

describe.each(PRESETS)('Directional rolls in the %s rule set', (_name, preset) => {
  it('rates each direction without changing the total ruler or score weights', () => {
    const set = preset();
    expect(rulerOf(set, 'roll_in')).toEqual({
      direction: 'higher_is_better',
      bounds: [21.05, 23.3, 24.7, 25.65, 26.15, 28.05, 30.05, 33.2],
    });
    expect(rulerOf(set, 'roll_out')).toEqual({
      direction: 'higher_is_better',
      bounds: [13.95, 15.2, 16.5, 19.85, 21.5, 22.9, 24.25, 25],
    });
    expect(rulerOf(set, 'rolls')?.bounds).toEqual([
      37.8, 39.7, 41.5, 43.3, 45.2, 47, 48.8, 50.6, 52.5,
    ]);
    for (const id of ['roll_in', 'roll_out']) {
      expect(rated(set, id, 0)).toEqual({ label: 'min', quality: 'bad' });
      expect(rated(set, id, 100)).toEqual({ label: 'max', quality: 'good' });
    }
  });

  it('places representative layouts on the calibrated rulers', () => {
    const set = preset();
    // English news measurements from the calibration sample, rounded to tenths.
    for (const [inside, outside, inBand, outBand] of [
      [20.3, 17.3, 'min', 'mid_low'], // Qwerty
      [25.9, 21.1, 'mid', 'mid'], // Colemak-DH
      [24.5, 23.9, 'low', 'high'], // Canary
      [34.3, 10.3, 'max', 'min'], // Hands Down Vibranium
      [19.4, 24.5, 'min', 'very_high'], // Bird
      [28.0, 26.2, 'mid_high', 'max'], // Magic Romak
    ] as const) {
      expect(rated(set, 'roll_in', inside).label).toBe(inBand);
      expect(rated(set, 'roll_out', outside).label).toBe(outBand);
    }
    expect(rated(set, 'roll_out', 17.3).quality).toBe('ok');
    expect(rated(set, 'roll_in', 25.9).quality).toBe('ok');
  });

  it.each([FIXTURE_EN, FIXTURE_PT])('rates the existing roll counts on each corpus', (text) => {
    const set = preset();
    const read = readAll(eighteenKeys(), text, set);
    const inward = read('roll_in');
    const outward = read('roll_out');
    expect(read('rolls').value as number).toBeCloseTo(
      (inward.value as number) + (outward.value as number),
      9,
    );
    for (const result of [inward, outward]) {
      expect(result.value).toBeTypeOf('number');
      expect(result.band).toEqual(classifyBand(result.value, rulerOf(set, result.id)));
      expect(result.band.label).not.toBeNull();
      expect(result.score_weight).toBe(0);
    }
  });
});

describe.each(PRESETS)('Onehand in the %s rule set', (_name, preset) => {
  it('is rated on nine equal steps from 0 to 7.7, higher is better', () => {
    const set = preset();
    expect(rulerOf(set, 'onehand')).toEqual({
      direction: 'higher_is_better',
      bounds: [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84],
    });
    // Graphite, Romak and Magic Romak, Colemak-DH and Qwerty, and past the last bound.
    expect(rated(set, 'onehand', 1.32)).toEqual({ label: 'very_low', quality: 'bad' });
    expect(rated(set, 'onehand', 1.72)).toEqual({ label: 'low', quality: 'bad' });
    expect(rated(set, 'onehand', 1.9)).toEqual({ label: 'low', quality: 'bad' });
    expect(rated(set, 'onehand', 2.58)).toEqual({ label: 'mid_low', quality: 'ok' });
    expect(rated(set, 'onehand', 2.85)).toEqual({ label: 'mid_low', quality: 'ok' });
    expect(rated(set, 'onehand', 6.9)).toEqual({ label: 'max', quality: 'good' });
    // Its parts stay unrated.
    expect(rulerOf(set, 'onehand_in')).toBeFalsy();
    expect(rulerOf(set, 'onehand_out')).toBeFalsy();
  });

  it('is the one-hand rolls both ways: inward plus outward, of the same trigrams', () => {
    const read = readAll(eighteenKeys(), FIXTURE_EN, preset());
    const total = read('onehand');
    expect(total.value as number).toBeGreaterThan(0);
    expect(total.value as number).toBeCloseTo(
      (read('onehand_in').value as number) + (read('onehand_out').value as number),
      9,
    );
    expect(total.band).toEqual(classifyBand(total.value, rulerOf(preset(), 'onehand')));
  });

  it('counts the fingers’ presses alone: the rolls of a letter on a thumb stay out', () => {
    // In terço, e r ç runs middle, index, thumb, inward on the left hand: a one-hand trigram with
    // the letter on a thumb in it, which the same rule without its finger-presses clause would count.
    const set = preset();
    const onehand = set.rules.find((r) => r.id === 'onehand')!;
    const unfiltered: Rule = {
      ...onehand,
      id: 'onehand_unfiltered',
      where: {
        all: [
          { hand_pattern: 'aaa' },
          { any: [{ direction: 'inward' }, { direction: 'outward' }] },
        ],
      },
    };
    const read = readAll(thumbLetterQwerty(), `${FIXTURE_PT} terço março`, {
      ...set,
      rules: [...set.rules, unfiltered],
    });
    const total = read('onehand').value as number;
    expect(total).toBeCloseTo(
      (read('onehand_in').value as number) + (read('onehand_out').value as number),
      9,
    );
    expect(read('onehand_unfiltered').value).not.toBeCloseTo(total, 6);
  });
});

describe.each(PRESETS)('Layer taps in the %s rule set', (_name, preset) => {
  it('is rated as Effort is drawn: min up to 1, max past 15, the Doc’s SFB steps between', () => {
    const set = preset();
    expect(rulerOf(set, 'layer_taps_per_100')).toEqual({
      direction: 'lower_is_better',
      bounds: [1, 1.7, 2.5, 3.5, 4.9, 7.1, 10.3, 15],
    });
    // Romak on English and on Portuguese, Magic Romak, Ben Vallack Piano.
    expect(rated(set, 'layer_taps_per_100', 0.51)).toEqual({ label: 'min', quality: 'good' });
    expect(rated(set, 'layer_taps_per_100', 3.73)).toEqual({ label: 'mid', quality: 'ok' });
    expect(rated(set, 'layer_taps_per_100', 5.62)).toEqual({ label: 'mid_high', quality: 'ok' });
    expect(rated(set, 'layer_taps_per_100', 16.57)).toEqual({ label: 'max', quality: 'bad' });
  });
});
