import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { normalizeText } from '../corpus/normalize.js';
import { eighteenKeys } from '../fixtures/boards.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import { classifyBand } from './bands.js';
import { cyanophage, layoutsDoc } from './presets.js';
import type { Bands, RuleSet } from './types.js';

/**
 * The rulers of the summary's numbers the Layouts Doc gives none for, or LayerBench drew: HSB,
 * Onehand and Layer taps (docs/research/hsb-onehand-layer-taps-bands.md). The values are the ones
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
