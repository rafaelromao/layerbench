import {
  type Bands,
  classifyBand,
  cyanophage,
  humanBand,
  layoutsDoc,
  RATINGS,
  ratingOf,
} from '@layerbench/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { RATING_NAMES } from '../components/format.js';
import { guidePage } from './pages.js';

let analyzing = '';
let metrics = '';

beforeAll(async () => {
  analyzing = await guidePage('analyzing')!.load();
  metrics = await guidePage('metrics')!.load();
});

/** The text of one `###` section of the guide, up to the next heading. */
function section(heading: string): string {
  const start = analyzing.indexOf(`### ${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const next = analyzing.slice(start + 4).search(/\n#{2,3} /);
  return analyzing.slice(start, next < 0 ? undefined : start + 4 + next);
}

interface Step {
  name: string;
  /** The bound the row gives, or the last bound for the open step above it. */
  bound: number;
  badge: string;
}

/** The steps of every ruler table in a piece of the guide, in order: name, bound, badge. */
function tables(text: string): Step[][] {
  const rulers: Step[][] = [];
  for (const line of text.split('\n')) {
    const m = /^\| ([a-z ]+) \| (?:above )?([\d.]+) \| (Great|Good|Fair|Weak|Poor) \|$/.exec(line);
    if (!m) continue;
    if (m[1] === 'min') rulers.push([]);
    rulers[rulers.length - 1].push({ name: m[1], bound: Number(m[2]), badge: m[3] });
  }
  return rulers;
}

/** What the engine says of a ruler, step by step: the name and badge each bound's value gets. */
function expected(bands: Bands): Step[] {
  const { bounds } = bands;
  return [...bounds, bounds.at(-1)! + 1].map((value, i) => {
    const band = classifyBand(value, bands);
    return {
      name: humanBand(band.label),
      bound: bounds[Math.min(i, bounds.length - 1)],
      badge: RATING_NAMES[ratingOf(band)!],
    };
  });
}

const ruleBands = (set: ReturnType<typeof layoutsDoc>, id: string): Bands =>
  set.rules.find((r) => r.id === id)!.bands!;

describe('the guide’s rulers', () => {
  it('draw the Layouts Doc rule set’s SFB and Effort as the set carries them', () => {
    const [sfb, effort, ...rest] = tables(section('The Layouts Doc rule set'));
    expect(rest).toEqual([]);
    expect(sfb).toEqual(expected(ruleBands(layoutsDoc(), 'sfb')));
    expect(effort).toEqual(expected(ruleBands(layoutsDoc(), 'effort')));
  });

  it('draw the cyanophage-like rule set’s SFB and Effort as the set carries them', () => {
    const [sfb, effort, ...rest] = tables(section('The cyanophage-like rule set'));
    expect(rest).toEqual([]);
    expect(sfb).toEqual(expected(ruleBands(cyanophage(), 'sfb')));
    // Another number than the Layouts Doc set's, on a ruler of its own.
    expect(effort).toEqual(expected(ruleBands(cyanophage(), 'effort')));
    expect(ruleBands(cyanophage(), 'effort')).not.toEqual(ruleBands(layoutsDoc(), 'effort'));
  });

  it('are the numbers the glossary gives, row by row', () => {
    // The glossary's table and its Effort rule row write the same bounds as the presets carry.
    const dot = (b: Bands) => b.bounds.join(' · ');
    expect(metrics).toContain(
      `| SFB | lower is better | ${dot(ruleBands(layoutsDoc(), 'sfb'))}; cyanophage-like: ${dot(ruleBands(cyanophage(), 'sfb'))} |`,
    );
    expect(metrics).toContain(
      `| Effort | lower is better | ${dot(ruleBands(layoutsDoc(), 'effort'))} (key widths per 100 characters); cyanophage-like: ${dot(ruleBands(cyanophage(), 'effort'))} |`,
    );
    expect(metrics).toContain(`Bands ${dot(ruleBands(layoutsDoc(), 'effort'))}, from *min*`);
    // And the paragraph on Effort's bands, which lists them a third time: all three agree.
    const effort = dot(ruleBands(layoutsDoc(), 'effort'));
    expect(metrics.split(effort).length - 1, 'places the glossary writes Effort’s bounds').toBe(3);
  });

  it('list the rulers LayerBench drew for HSB, Onehand and Layer taps as both presets carry them', () => {
    const dot = (b: Bands) => b.bounds.join(' · ');
    const direction = (b: Bands) => (b.direction ?? 'lower_is_better').replace(/_/g, ' ');
    for (const [name, id, unit] of [
      ['HSB', 'hsb', ''],
      ['Onehand', 'onehand', ''],
      ['Layer taps', 'layer_taps_per_100', ' (per 100 symbols)'],
    ] as const) {
      const bands = ruleBands(layoutsDoc(), id);
      // One ruler for both presets, in the Bands table and in the metric's own row.
      expect(ruleBands(cyanophage(), id), id).toEqual(bands);
      expect(metrics, id).toContain(`| ${name} | ${direction(bands)} | ${dot(bands)}${unit} |`);
      const row = metrics.split('\n').find((l) => l.startsWith(`| \`${id}\` |`));
      expect(row, id).toContain(`Bands ${dot(bands)}`);
    }
    // The badges read one-hand rolls the other way round, as alternation and rolls.
    expect(section('What the badges mean').replace(/\s+/g, ' ')).toMatch(
      /alternation, rolls, one-hand rolls and the in:out roll ratio, which are the other way round/,
    );
  });

  it('list FSB’s two rulers, the Layouts Doc set’s and the cyanophage-like set’s own', () => {
    const dot = (b: Bands) => b.bounds.join(' · ');
    const doc = ruleBands(layoutsDoc(), 'fsb');
    const own = ruleBands(cyanophage(), 'fsb');
    // The playground's scissors count other pairs than the Doc's, so its set rates them its own way.
    expect(own).not.toEqual(doc);
    expect(metrics).toContain(
      `| Full scissors | lower is better | ${dot(doc)}; cyanophage-like: ${dot(own)} |`,
    );
    const row = metrics.split('\n').find((l) => l.startsWith('| `fsb` |'));
    expect(row).toContain(`Bands ${dot(doc)}; cyanophage-like ${dot(own)}`);
    // The badges say whose ruler it is: the Doc's scissors row, carried to each set's count.
    expect(section('What the badges mean').replace(/\s+/g, ' ')).toMatch(
      /full and half scissors' \(\*\*FSB\*\*, \*\*HSB\*\*\)/,
    );
  });

  it('rate nine steps as the table of the badges says, best to worst', () => {
    const parts = [...section('What the badges mean').matchAll(/^\| (\w+) \| (\d) \| (.+) \|$/gm)];
    expect(parts.map((m) => m[1])).toEqual(RATINGS.map((r) => RATING_NAMES[r]));
    expect(parts.map((m) => Number(m[2]))).toEqual([5, 4, 3, 2, 1]);
    const steps = parts.flatMap((m) => Array(m[3].endsWith('two') ? 2 : 1).fill(m[1]));
    for (const ruler of tables(section('The Layouts Doc rule set')))
      expect(ruler.map((s) => s.badge)).toEqual(steps);
  });
});
