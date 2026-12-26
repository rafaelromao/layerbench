import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { normalizeText } from '../corpus/normalize.js';
import { FIXTURE_EN } from '../fixtures/index.js';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { BUNDLED_LAYOUTS, bundledLayout } from '../layouts/index.js';
import { findHomeKeys } from '../sim/accumulator.js';
import { explainRule } from './explain.js';
import { FINGER_SPEED, PRESS_DEPTH } from './finger-work.js';
import { cyanophage, layoutsDoc } from './presets.js';
import { citeRule, ruleReferences } from './references.js';
import { ruleSetFromJson, ruleSetToJson, safeParseRuleSet } from './serialize.js';
import type { Rule, RuleResult, RuleSet } from './types.js';

/** The Layouts Doc set's Effort, worked by hand: distances in key widths, times how slow the finger is. */
const OPTS = { caseMode: 'fold', textClass: 'letters+digits' } as const;
const { pinky, ring, middle, index, thumb } = FINGER_SPEED;
const SLOW = {
  pinky: index / pinky,
  ring: index / ring,
  middle: index / middle,
  thumb: index / thumb,
};
const D = PRESS_DEPTH;

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/** A 34-key board with these bindings, space on the inner left thumb. */
function board(
  base: Record<string, Binding | string>,
  layers: Record<string, Record<string, Binding | string>> = {},
  more: Partial<Layout> = {},
): Layout {
  const bind = (b: Record<string, Binding | string>) =>
    Object.fromEntries(Object.entries(b).map(([id, v]) => [id, typeof v === 'string' ? kp(v) : v]));
  return {
    format: 'layerbench/layout@1',
    name: 'Hand-worked',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      { id: 'base', bindings: bind({ L0: ' ', ...base }) },
      ...Object.entries(layers).map(([id, b]) => ({ id, bindings: bind(b) })),
    ],
    ...more,
  };
}

function effort(layout: Layout, text: string, options: Parameters<typeof analyze>[2] = {}) {
  const report = analyze(layout, normalizeText(text, OPTS), { caseMode: 'fold', ...options });
  return report.results.find((r) => r.id === 'effort') as RuleResult;
}

/** The whole cost of a text, not its average per hundred characters. */
const cost = (layout: Layout, text: string): number =>
  ((effort(layout, text).value as number) * [...text].length) / 100;

const PLAIN = board({
  LTP: 'q',
  LTR: 'w',
  LTM: 'e',
  LTI: 't',
  LHR: 's',
  LHM: 'd',
  LHI: 'f',
  LHC: 'g',
  LBR: 'x',
  LBM: 'c',
  LBI: 'b',
  RHI: 'j',
  RHM: 'k',
});

/** `y` on the index and middle keys of the top row, beside letters of their own. */
const COMBO = board(
  { LTR: 'w', LTI: 't', LBR: 'x', LBM: 'c', LBI: 'b', LHC: 'g', RHI: 'j' },
  {},
  {
    combos: [
      { id: 'y', keys: ['LTI', 'LTM'], binding: kp('y'), layers: ['base'], timeoutMs: 30 },
      { id: 'z', keys: ['LBR', 'LBM'], binding: kp('z'), layers: ['base'], timeoutMs: 30 },
    ],
  },
);

describe('reach and press', () => {
  it('charges a home key its press alone, and another key the way from home', () => {
    expect(cost(PLAIN, 'f')).toBeCloseTo(D, 9);
    expect(cost(PLAIN, 't')).toBeCloseTo(1 + D, 9);
  });

  it('counts a move for more on a slower finger', () => {
    expect(cost(PLAIN, 'd')).toBeCloseTo(SLOW.middle * D, 9);
    expect(cost(PLAIN, 'q')).toBeCloseTo(SLOW.pinky * (1 + D), 9);
  });

  it('goes from the finger’s last key when it pressed it just before', () => {
    expect(cost(PLAIN, 'bt')).toBeCloseTo(1 + D + (2 + D), 9);
    // Pressed twice, a key costs no way the second time.
    expect(cost(PLAIN, 'tt')).toBeCloseTo(1 + D + D, 9);
  });

  it('starts nearer home the more presses have passed: 1, ½, ¼, ⅛, then home', () => {
    const away = (between: string) => cost(PLAIN, `b${between}t`) - cost(PLAIN, `b${between}`);
    expect(away('')).toBeCloseTo(2 + D, 9);
    expect(away('k')).toBeCloseTo(0.5 * 2 + 0.5 * 1 + D, 9);
    expect(away('kj')).toBeCloseTo(0.25 * 2 + 0.75 * 1 + D, 9);
    expect(away('kjk')).toBeCloseTo(0.125 * 2 + 0.875 * 1 + D, 9);
    expect(away('kjkj')).toBeCloseTo(1 + D, 9);
  });

  it('follows the fingers from one word to the next', () => {
    const space = SLOW.thumb * D;
    expect(cost(PLAIN, 'b t')).toBeCloseTo(1 + D + space + (0.5 * 2 + 0.5 * 1 + D), 9);
  });
});

describe('thumbs', () => {
  it('rest where they type space, and pay for every press and any way', () => {
    const layout = board({ L1: 'n', R0: 'h' });
    // The right thumb has no space bar: it rests on its innermost key.
    expect(cost(layout, 'h')).toBeCloseTo(SLOW.thumb * D, 9);
    const c = compileLayout(layout);
    const [l0, l1] = ['L0', 'L1'].map((id) => c.keys[c.keyIndex.get(id) as number]);
    const apart = Math.hypot(l0.x - l1.x, l0.y - l1.y);
    expect(cost(layout, 'n')).toBeCloseTo(SLOW.thumb * (apart + D), 9);
    // A letter then space on one thumb is a way back.
    expect(cost(layout, 'n h')).toBeCloseTo(SLOW.thumb * (apart + D + apart + D + D), 9);
  });
});

describe('layers', () => {
  it('charges a one-shot tap as a press, on the one character it types', () => {
    const layout = board({ R0: { kind: 'sl', layer: 'sym' }, LHI: 'f' }, { sym: { LTI: 'v' } });
    expect(cost(layout, 'v')).toBeCloseTo(SLOW.thumb * D + (1 + D), 9);
  });

  it('charges a hold once for every key typed under it', () => {
    const layout = board(
      { R0: { kind: 'mo', layer: 'sym' }, LHI: 'f' },
      { sym: { LTI: 'v', RHM: 'm' } },
    );
    expect(cost(layout, 'v')).toBeCloseTo(SLOW.thumb * D + (1 + D), 9);
    expect(cost(layout, 'vm')).toBeCloseTo(SLOW.thumb * D + (1 + D) + SLOW.middle * D, 9);
  });

  it('keeps a finger on the key it holds until it lets go', () => {
    const letters = { RHI: 'h', RHM: 'i', RHR: 'l' };
    const held = board({ LBI: { kind: 'mo', layer: 'sym' }, LTI: 't' }, { sym: letters });
    const under = 1 + D + (D + SLOW.middle * D + SLOW.ring * D) * 2;
    // Six presses after it went down, the index still comes from the held key.
    expect(cost(held, 'hilhilt')).toBeCloseTo(under + (2 + D), 9);
  });

  it('charges a macro one press, however much it types', () => {
    const layout = board({ LTI: { kind: 'macro', symbols: 'the' } });
    expect(cost(layout, 'the')).toBeCloseTo(1 + D, 9);
  });

  it('charges a combo each of its keys, by the finger on it', () => {
    expect(cost(COMBO, 'y')).toBeCloseTo(1 + D + SLOW.middle * (1 + D), 9);
    // Each finger comes from its own last key: the index from `b`, the middle finger from home.
    expect(cost(COMBO, 'by')).toBeCloseTo(1 + D + (2 + D) + SLOW.middle * (1 + D), 9);
    // And is where the combo left it for the next: `t` is the index's half of it.
    expect(cost(COMBO, 'yt')).toBeCloseTo(cost(COMBO, 'y') + D, 9);
  });
});

describe('hard words', () => {
  it('are each typed from rest, by the Effort of the set, a hold kept until it lets go', () => {
    const layout = board(
      { LBI: { kind: 'mo', layer: 'sym' }, LTI: 't' },
      { sym: { RHI: 'h', RHM: 'i', RHR: 'l' } },
    );
    const words = (text: string, params?: Rule['params']) => {
      const set = structuredClone(layoutsDoc());
      const rule = set.rules.find((r) => r.id === 'hard_words') as Rule;
      if (params) rule.params = params;
      const report = analyze(layout, normalizeText(text, OPTS), { caseMode: 'fold', ruleSet: set });
      return report.results.find((r) => r.id === 'hard_words')?.items ?? [];
    };
    // A word costs what it costs alone: the space before it, and the word before that, are nothing.
    const [word] = words('hilhilt hilhilt');
    expect(word.label).toBe('hilhilt');
    expect(word.distance).toBeCloseTo(cost(layout, 'hilhilt'), 9);
    // A combo is each of its keys there too, and pairs with the presses beside it.
    const set = structuredClone(layoutsDoc());
    const report = analyze(COMBO, normalizeText('wzyg wzyg', OPTS), { ruleSet: set });
    const items = report.results.find((r) => r.id === 'hard_words')?.items;
    expect(items?.[0].distance).toBeCloseTo(cost(COMBO, 'wzyg'), 9);
    // Any of its parameters makes it finger work: seven presses and the hold, at half a key each.
    const [bare] = words('hilhilt hilhilt', { press_depth: 0.5 });
    expect(bare.distance).toBeCloseTo(8 * 0.5 + 1 + 2, 9);
  });
});

describe('fingers pulled apart', () => {
  const spread = (a: string, b: string) =>
    cost(PLAIN, a + b) - cost(PLAIN, a) - (cost(PLAIN, `j${b}`) - cost(PLAIN, 'j'));

  it('charges scissors the rows between the keys, half on each finger', () => {
    const both = (SLOW.ring + SLOW.middle) / 2;
    expect(spread('w', 'c')).toBeCloseTo(2 * both, 9);
    expect(spread('s', 'c')).toBeCloseTo(1 * both, 9);
    // The other way up, the longer finger higher, is no scissor.
    expect(spread('e', 'x')).toBeCloseTo(0, 9);
  });

  it('charges a scissor between fingers that are not neighbours half, as FSB and HSB weigh it', () => {
    expect(spread('w', 'b')).toBeCloseTo(0, 9); // the index is happy lower
    expect(spread('q', 'c')).toBeCloseTo((2 * 0.5 * (SLOW.pinky + SLOW.middle)) / 2, 9);
  });

  it('charges a lateral stretch the columns past the fingers’ own', () => {
    expect(spread('d', 'g')).toBeCloseTo((1 * (SLOW.middle + 1)) / 2, 9);
    expect(spread('d', 'f')).toBeCloseTo(0, 9);
  });

  it('pairs each finger of a combo with the press before it and the one after', () => {
    /** What typing `a` then `b` adds past the way and the press of each key of `b`. */
    const pulls = (a: string, b: string, keys: number) =>
      cost(COMBO, a + b) - cost(COMBO, a) - keys;
    const half = (...slow: number[]) => slow.reduce((x, y) => x + y) / 2;
    // The ring finger on `w`, then the middle finger of `z` two rows under it. Its own ring finger
    // is on the same finger as `w`: a way, not a pair.
    const z = SLOW.ring * (2 + D) + SLOW.middle * (1 + D);
    expect(pulls('w', 'z', z)).toBeCloseTo(2 * half(SLOW.ring, SLOW.middle), 9);
    // `x`, then the index of `y` two rows over it, no neighbour of it. The middle finger likes it so.
    const y = 1 + D + SLOW.middle * (1 + D);
    expect(pulls('x', 'y', y)).toBeCloseTo(2 * 0.5 * half(SLOW.ring, 1), 9);
    // After a combo as before one: its middle finger, and the index on the inner column.
    const c = compileLayout(COMBO);
    const [top, inner] = ['LTI', 'LHC'].map((id) => c.keys[c.keyIndex.get(id) as number]);
    const way = Math.hypot(top.x - inner.x, top.y - inner.y);
    expect(pulls('y', 'g', way + D)).toBeCloseTo(1 * half(SLOW.middle, 1), 9);
    // Two in a row: the index of `y` over both fingers of `z`.
    const after = SLOW.ring * (1 + D) + SLOW.middle * (2 + D);
    const [near, far] = [2 * half(1, SLOW.middle), 2 * 0.5 * half(1, SLOW.ring)];
    expect(pulls('y', 'z', after)).toBeCloseTo(near + far, 9);
  });

  it('pulls a finger on two keys of a combo once, whichever way they are written', () => {
    const way = (keys: string[]) => {
      const layout = board(
        { LBM: 'o' },
        {},
        { combos: [{ id: 'v', keys, binding: kp('v'), layers: ['base'], timeoutMs: 30 }] },
      );
      // The index on its top and home keys, over the middle finger two rows and one row down: the
      // two of the top key, and not the one of the other on top of them.
      const full = (2 * (1 + SLOW.middle)) / 2;
      const alone = cost(layout, 'o') + cost(layout, 'v');
      expect(cost(layout, 'ov') - alone, keys.join('+')).toBeCloseTo(full, 9);
      expect(cost(layout, 'vo') - alone, keys.join('+')).toBeCloseTo(full, 9);
    };
    way(['LTI', 'LHI']);
    way(['LHI', 'LTI']);
  });

  it('adds up to the number by key, finger and hand, a combo’s keys each with their own', () => {
    const text = 'wzygzy xyby';
    const { value, key_scale, per_key, per_finger, per_hand } = effort(COMBO, text);
    const c = compileLayout(COMBO);
    const at = (id: string) => (per_key?.[c.keyIndex.get(id) as number] ?? 0) * (key_scale ?? 0);
    const sum = (parts: object | undefined) =>
      Object.values(parts ?? {}).reduce((x: number, y: number) => x + y, 0);
    expect(sum(per_key) * (key_scale as number)).toBeCloseTo(value as number, 9);
    expect(sum(per_finger)).toBeCloseTo(100, 9);
    expect(sum(per_hand)).toBeCloseTo(100, 9);
    // `y` is on no key of its own: what its two keys have is the combo's.
    expect(at('LTM')).toBeGreaterThan(0);
    expect(at('LTI')).toBeGreaterThan(0);
  });

  it('makes no pair over a layer tap or a space', () => {
    const layout = board({ R0: { kind: 'sl', layer: 'sym' }, LTR: 'w' }, { sym: { LBM: 'v' } });
    expect(cost(layout, 'wv')).toBeCloseTo(cost(layout, 'w') + cost(layout, 'v'), 9);
    expect(cost(PLAIN, 'w c')).toBeCloseTo(cost(PLAIN, 'w') + SLOW.thumb * D + cost(PLAIN, 'c'), 9);
  });
});

describe('a character the layout cannot type', () => {
  it('costs nothing, moves no finger, and lets no scissor be made over it', () => {
    // `é` is on no key: the index is still on `b` when it goes to `t`, and `w` and `c` are no pair.
    const typed = (text: string) => (effort(PLAIN, text).value as number) / 100;
    expect(typed('béb') * 2).toBeCloseTo(cost(PLAIN, 'bb'), 9);
    expect(typed('bét') * 2).toBeCloseTo(cost(PLAIN, 'bt'), 9);
    expect(typed('wéc') * 2).toBeCloseTo(cost(PLAIN, 'w') + cost(PLAIN, 'c'), 9);
  });
});

describe('the number', () => {
  it('is per hundred characters typed, whatever Space is set to', () => {
    const layout = bundledLayout('qwerty') as Layout;
    const doc = layoutsDoc();
    const values = (['no_space', 'with_space'] as const).map(
      (universe) =>
        effort(layout, FIXTURE_EN, { ruleSet: { ...doc, globals: { universe } } }).value as number,
    );
    expect(values[0]).toBeGreaterThan(0);
    expect(values[1]).toBeCloseTo(values[0], 9);
  });

  it('favours no hand: a layout and its mirror image score the same', () => {
    const base = bundledLayout('qwerty') as Layout;
    const other = (id: string) => (id[0] === 'L' ? `R${id.slice(1)}` : `L${id.slice(1)}`);
    const flip = (b: Record<string, Binding>) =>
      Object.fromEntries(Object.entries(b).map(([id, v]) => [other(id), v]));
    const mirrored: Layout = {
      ...base,
      name: 'Mirrored',
      keys: { ...base.keys, space: other(base.keys?.space as string) },
      layers: base.layers.map((l) => ({ ...l, bindings: flip(l.bindings) })),
    };
    expect(effort(mirrored, FIXTURE_EN).value).toBeCloseTo(
      effort(base, FIXTURE_EN).value as number,
      6,
    );
  });

  it('is not the cyanophage-like set’s, which keeps its costs per key', () => {
    const rule = (id: string) =>
      [layoutsDoc(), cyanophage()].map((s) => s.rules.find((r) => r.id === id));
    const [doc, cyano] = rule('effort');
    expect(doc).toMatchObject({ source: 'travel', travel_mode: 'returning', scale: 100 });
    expect(cyano).toMatchObject({ source: 'ngram', aggregate: 'weighted_sum', scale: 577 });
    expect(rule('hard_words')[1]?.params).toBeUndefined();
  });
});

describe('where fingers rest', () => {
  it('is each finger’s own column on the home row, never the inner or outer one', () => {
    for (const layout of BUNDLED_LAYOUTS) {
      const c = compileLayout(layout);
      const home = findHomeKeys(c);
      for (const [finger, at] of Object.entries(home)) {
        if (finger.endsWith('T') || at < 0) continue;
        const { col, inner } = c.keys[at];
        expect(inner, `${layout.id} ${finger}`).toBe(false);
        expect(col, `${layout.id} ${finger}`).toBeGreaterThan(0);
      }
      const space = c.keys[c.spaceKey];
      if (space?.thumb) expect(c.keys[home[space.finger]].id, `${layout.id}`).toBe(space.id);
    }
  });
});

describe('a rule set’s document', () => {
  const effortIn = (set: RuleSet) => set.rules.find((r) => r.id === 'effort') as Rule;
  /** An Effort of key costs, written out as a saved set has it. */
  const KEY_COSTS = {
    id: 'effort',
    label: 'Effort',
    family: 'effort',
    description: cyanophage().rules.find((r) => r.id === 'effort')?.description,
    source: 'ngram',
    ngram: { n: 1 },
    aggregate: 'weighted_sum',
    scale: 577,
    bands: { direction: 'lower_is_better', bounds: [400, 426, 454, 489, 540, 617, 732, 900] },
    enabled: true,
  };

  it('keeps the Effort a set was saved with, explained and cited as what it is', () => {
    const sfb = layoutsDoc().rules.find((r) => r.id === 'sfb') as Rule;
    const read = ruleSetFromJson(
      JSON.stringify({ id: 'mine', globals: {}, rules: [sfb, KEY_COSTS] }),
    );
    if (!read.ok) throw new Error(read.error);
    const mine = read.ruleSet;
    // `p` costs 3 on the grid and `f` nothing: 577 × 3 ÷ 2 characters.
    const layout = bundledLayout('qwerty') as Layout;
    expect(effort(layout, 'pf', { ruleSet: mine }).value).toBeCloseTo((577 * 3) / 2, 9);
    expect(explainRule(effortIn(mine), mine).number).toMatch(/^The cost of every key pressed/);
    const { refs, edited } = citeRule(effortIn(mine), mine);
    expect(refs).toEqual(ruleReferences('effort', 'cyanophage'));
    expect(edited).toBe(true);
  });

  it('is cited as key costs still, whatever they are changed to', () => {
    const set = structuredClone(cyanophage());
    for (const id of ['effort', 'hard_words']) {
      const rule = set.rules.find((r) => r.id === id) as Rule;
      rule.params = { effort: { L0: 2 } };
      expect(citeRule(rule, set), id).toEqual({
        refs: ruleReferences(id, 'cyanophage'),
        edited: true,
      });
    }
    // Finger work with a part changed is finger work.
    const doc = structuredClone(layoutsDoc());
    effortIn(doc).params = { press_depth: 0.1 };
    expect(citeRule(effortIn(doc), doc)).toEqual({ refs: ruleReferences('effort'), edited: true });
  });

  it('carries the finger speeds, the depth and the spreads, which can be changed there', () => {
    const doc = layoutsDoc();
    const read = ruleSetFromJson(ruleSetToJson(doc));
    if (!read.ok) throw new Error(read.error);
    expect(effortIn(read.ruleSet)).toEqual(effortIn(doc));
    const changed = structuredClone(doc);
    effortIn(changed).params = { press_depth: 0.5 };
    // Every finger alike, no spreads: `f` its depth, `t` the row up and its depth.
    expect(((effort(PLAIN, 'ft', { ruleSet: changed }).value as number) * 2) / 100).toBeCloseTo(
      0.5 + 1.5,
      9,
    );
    effortIn(changed).enabled = false;
    const report = analyze(PLAIN, normalizeText('ft', OPTS), { ruleSet: changed });
    expect(report.results.some((r) => r.id === 'effort')).toBe(false);
  });

  it('is refused where a spread’s condition or a finger’s speed cannot be read', () => {
    const refused = (change: (params: NonNullable<Rule['params']>) => void) => {
      const set = structuredClone(layoutsDoc());
      change(effortIn(set).params as NonNullable<Rule['params']>);
      return safeParseRuleSet(set);
    };
    const at = refused((p) => {
      p.spreads = [{ name: 'Odd', by: 'rows', where: { at: [0, 2], same_hand: true } }];
    });
    expect(at).toMatchObject({
      ok: false,
      faults: [{ path: ['rules', expect.any(Number), 'params', 'spreads', 0, 'where', 'at', 1] }],
    });
    expect(refused((p) => (p.finger_speed = { index: 0 })).ok).toBe(false);
  });
});
