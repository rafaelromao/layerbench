import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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

/** docs/METRICS.md, whose table of bands prints every ruler a reader looks up. */
const METRICS = fileURLToPath(new URL('../../../../docs/METRICS.md', import.meta.url));

/**
 * Every ruler of the built-in rules, once: the rule, the name of its row in docs/METRICS.md's table
 * of bands (none for the two layer rules the table leaves out, whose rows in the Layers table print
 * their bands instead), and the ruler. The cyanophage-like set takes the same but where it has its
 * own, for SFB, full scissors and Effort.
 */
const RULERS: {
  id: string;
  row: string | null;
  direction: Bands['direction'];
  bounds: number[];
  labels?: string[];
  cyanophage?: number[];
}[] = [
  {
    id: 'alternation',
    row: 'Alternation',
    direction: 'higher_is_better',
    bounds: [23.9, 26.8, 29.7, 32.6, 35.4, 38.3, 41.2, 44.1, 47.0],
  },
  {
    id: 'rolls',
    row: 'Rolls',
    direction: 'higher_is_better',
    bounds: [37.8, 39.7, 41.5, 43.3, 45.2, 47.0, 48.8, 50.6, 52.5],
  },
  {
    id: 'roll_in',
    row: 'Inward',
    direction: 'higher_is_better',
    bounds: [21.05, 23.3, 24.7, 25.65, 26.15, 28.05, 30.05, 33.2],
  },
  {
    id: 'roll_out',
    row: 'Outward',
    direction: 'higher_is_better',
    bounds: [13.95, 15.2, 16.5, 19.85, 21.5, 22.9, 24.25, 25.0],
  },
  {
    id: 'in_out_ratio',
    row: 'In:out roll ratio',
    direction: 'higher_is_better',
    bounds: [0.8, 1.2, 1.7, 2.1, 2.6, 3.0, 3.5, 3.9, 4.4],
  },
  {
    id: 'sfb',
    row: 'SFB',
    direction: 'lower_is_better',
    bounds: [0.525, 0.625, 0.735, 0.875, 1.075, 1.825, 2.485, 3.425],
    cyanophage: [0.235, 0.47, 0.706, 0.941, 1.176, 1.411, 1.646, 1.881],
  },
  { id: 'sfs', row: 'SFS', direction: 'lower_is_better', bounds: [5.3, 5.7, 6.1, 6.5, 6.9, 7.3] },
  {
    id: 'fsb',
    row: 'Full scissors',
    direction: 'lower_is_better',
    bounds: [0.043, 0.086, 0.153, 0.223, 0.296, 0.355, 0.443],
    cyanophage: [0.097, 0.168, 0.29, 0.436, 0.587, 0.696, 0.876],
  },
  {
    id: 'redirect',
    row: 'Redirects',
    direction: 'lower_is_better',
    bounds: [2.8, 3.6, 4.5, 5.4, 6.2, 7.0, 9.0],
  },
  {
    id: 'pinky_off',
    row: 'Pinky off home',
    direction: 'lower_is_better',
    bounds: [1.8, 2.7, 3.5, 4.3, 5.2, 5.9, 6.8],
  },
  {
    id: 'lsb',
    row: 'LSB',
    direction: 'lower_is_better',
    bounds: [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0],
  },
  {
    id: 'hsb',
    row: 'HSB',
    direction: 'lower_is_better',
    bounds: [2.03, 2.51, 2.9, 3.82, 4.65, 4.98, 5.5],
  },
  {
    id: 'onehand',
    row: 'Onehand',
    direction: 'higher_is_better',
    bounds: [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84],
  },
  {
    id: 'hand_balance',
    row: 'Hand balance',
    direction: 'lower_is_better',
    bounds: [5, 11],
    labels: ['even', 'leans', 'heavy'],
  },
  {
    id: 'total_hand_balance',
    row: 'Total Hand Balance',
    direction: 'lower_is_better',
    bounds: [10, 20],
    labels: ['even', 'leans', 'heavy'],
  },
  {
    id: 'effort',
    row: 'Effort',
    direction: 'lower_is_better',
    bounds: [71, 73, 75, 77, 81, 86, 94, 106],
    cyanophage: [400, 426, 454, 489, 540, 617, 732, 900],
  },
  {
    id: 'layer_taps_per_100',
    row: 'Layer taps',
    direction: 'lower_is_better',
    bounds: [1, 1.7, 2.5, 3.5, 4.9, 7.1, 10.3, 15],
  },
  {
    id: 'wasted_one_shots',
    row: null,
    direction: 'lower_is_better',
    bounds: [1.0, 2.0, 5.0, 10.0, 20.0],
  },
  {
    id: 'extra_keystrokes',
    row: null,
    direction: 'lower_is_better',
    bounds: [0.02, 0.04, 0.06, 0.08, 0.1, 0.15],
  },
];

/** The cells of a Markdown table row: a `\|` is a pipe inside a cell. */
function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replaceAll('\\|', '|'));
}

const NUMBERS = String.raw`\d+(?:\.\d+)?(?: · \d+(?:\.\d+)?)*`;
const numbers = (s: string | undefined) => s?.split(' · ').map(Number);

/** A row of METRICS.md's table of bands, read as a ruler: what it prints, and nothing else. */
interface BandRow {
  row: string;
  direction: string;
  bounds?: number[];
  labels?: string[];
  cyanophage?: number[];
}

/** The rows of METRICS.md's table of bands. */
function bandRows(doc: string): BandRow[] {
  const lines = doc.split('\n');
  const header = lines.indexOf('| Metric | Direction | Upper bounds (%) |');
  const rows: BandRow[] = [];
  for (let i = header + 2; header >= 0 && i < lines.length && lines[i].startsWith('|'); i++) {
    const [row = '', direction = '', ruler = ''] = cells(lines[i]);
    rows.push({
      row,
      direction: direction.replaceAll(' ', '_'),
      bounds: numbers(new RegExp(`^(${NUMBERS})`).exec(ruler)?.[1]),
      labels: /→ ([a-z]+(?: · [a-z]+)*)/.exec(ruler)?.[1].split(' · '),
      cyanophage: numbers(new RegExp(`cyanophage-like: (${NUMBERS})`).exec(ruler)?.[1]),
    });
  }
  return rows;
}

describe('every ruler, held to one table', () => {
  it.each(PRESETS)(
    'is in the %s rule set as the table has it, and none is not in it',
    (name, preset) => {
      const banded = Object.fromEntries(
        preset()
          .rules.filter((r) => r.bands)
          .map((r) => [r.id, r.bands]),
      );
      const held = Object.fromEntries(
        RULERS.map(({ id, direction, bounds, labels, cyanophage }) => [
          id,
          {
            direction,
            bounds: name === 'cyanophage-like' ? (cyanophage ?? bounds) : bounds,
            ...(labels ? { labels } : {}),
          },
        ]),
      );
      expect(banded).toEqual(held);
    },
  );

  it("is printed in docs/METRICS.md's table of bands as the table has it, row for row", () => {
    const rows = bandRows(readFileSync(METRICS, 'utf8'));
    expect(rows.map((r) => r.row).sort()).toEqual(
      RULERS.flatMap((r) => (r.row ? [r.row] : [])).sort(),
    );
    for (const { row, direction, bounds, labels, cyanophage } of RULERS) {
      if (!row) continue;
      expect(rows.find((r) => r.row === row)).toEqual({
        row,
        direction,
        bounds,
        labels,
        cyanophage,
      });
    }
  });

  it("is printed as the table has it where its rule's row in METRICS.md prints its bands", () => {
    const lines = readFileSync(METRICS, 'utf8').split('\n');
    for (const { id, row, bounds, cyanophage } of RULERS) {
      const line = lines.find((l) => l.startsWith(`| \`${id}\` |`)) ?? '';
      const printed = numbers(new RegExp(`Bands (${NUMBERS})`).exec(line)?.[1]);
      // The table of bands leaves these out: their own rows are where the doc prints them.
      if (!row) expect(printed, `${id}'s row prints no bands`).toBeDefined();
      if (printed) expect(printed, id).toEqual(bounds);
      const own = numbers(new RegExp(`cyanophage-like (${NUMBERS})`).exec(line)?.[1]);
      if (own) expect(own, `${id}, cyanophage-like`).toEqual(cyanophage);
    }
  });
});
