import { describe, expect, it } from 'vitest';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { explain, type SimulateOptions, simulate } from './resolver.js';

/**
 * A layer a key leaves on, by a toggle or a switch, is left again for a character it hides: the
 * press that turns it off is one of the word's.
 */

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
const tog = (layer: string): Binding => ({ kind: 'tog', layer });

/**
 * Letters on the base layer, `a` `b` `c` on the right home row, and `1` `2` `€` over them on `num`,
 * which RBR toggles. `num` is transparent but for those, so RBR turns it off as well.
 */
function board(
  base: Record<string, Binding> = {},
  num: Record<string, Binding> = {},
  more: Partial<Layout> = {},
): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'A toggled layer',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          RHI: kp('a'),
          RHM: kp('b'),
          RHR: kp('c'),
          RBR: tog('num'),
          L0: kp(' '),
          ...base,
        },
      },
      {
        id: 'num',
        bindings: { '*': { kind: 'trans' }, RHI: kp('1'), RHM: kp('2'), RHR: kp('€'), ...num },
      },
    ],
    ...more,
  };
}

const fold: SimulateOptions = { caseMode: 'fold', crossWord: 'reset' };

function run(layout: Layout, text: string, options = fold) {
  const compiled = compileLayout(layout);
  const t = explain(compiled, text, options);
  return {
    out: t.steps.map((s) => s.symbols).join(''),
    keys: t.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key),
    missing: Object.fromEntries(t.coverage.unproducible),
    stats: simulate(compiled, text, options).tables.stats,
  };
}

describe('a layer left on by a toggle', () => {
  it('is left by the key that turned it on, for a character it hides', () => {
    const t = run(board(), '1a');
    expect(t.missing).toEqual({});
    expect(t.out).toBe('1a');
    expect(t.keys).toEqual(['RBR', 'RHI', 'RBR', 'RHI']);
  });

  it('is left in the middle of a word, and the press that leaves it counts', () => {
    const t = run(board(), 'a€b');
    expect(t.missing).toEqual({});
    expect(t.keys).toEqual(['RHI', 'RBR', 'RHR', 'RBR', 'RHM']);
    expect(t.stats).toMatchObject({ symbols: 3, words: 1, keystrokes: 5, layer_taps: 2 });
  });

  describe('by whatever turns it off', () => {
    const none: Binding = { kind: 'none' };
    /** The layer hides the key that turned it on, so only what a test gives turns it off. */
    const oneWay = (num: Record<string, Binding>, more: Partial<Layout> = {}, base = {}) =>
      board(base, { RBR: none, ...num }, more);

    it.each<[string, Binding]>([
      ['a toggle on the layer itself', tog('num')],
      ['a toggle that only turns it off', { kind: 'tog', layer: 'num', mode: 'off' }],
      ['a switch to the base layer', { kind: 'to', layer: 'base' }],
      ['a toggle on a hold', { kind: 'hold_tap', tap: kp('3'), hold: tog('num') }],
    ])('%s', (_, binding) => {
      const t = run(oneWay({ RBM: binding }), '1a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBM', 'RHI']);
    });

    it('not a toggle that only turns it on', () => {
      const t = run(oneWay({ RBM: { kind: 'tog', layer: 'num', mode: 'on' } }), '1a');
      expect(t.missing).toEqual({ a: 1 });
    });

    it('a switch to another layer the character shows through', () => {
      const layout = oneWay({ RBM: { kind: 'to', layer: 'nav' } });
      layout.layers.push({ id: 'nav', bindings: { '*': { kind: 'trans' } } });
      const t = run(layout, '1a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBM', 'RHI']);
    });

    it('a later tap of a tap dance', () => {
      const dance: Binding = { kind: 'tap_dance', bindings: [kp('3'), tog('num')] };
      const t = run(oneWay({ RBM: dance }), '1a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBM', 'RBM', 'RHI']);
    });

    it("a mod-morph's part, with the modifier held for that press alone", () => {
      const morph: Binding = {
        kind: 'mod_morph',
        mods: ['LSHIFT'],
        default: kp('3'),
        morphed: tog('num'),
      };
      const layout = oneWay({ RBM: morph }, {}, { LHI: { kind: 'mod', mod: 'LSHIFT' } });
      for (const caseMode of ['fold', 'model'] as const) {
        const t = run(layout, '1a', { ...fold, caseMode });
        expect(t.missing).toEqual({});
        expect(t.out).toBe('1a');
        expect(t.keys).toEqual(['RBR', 'RHI', 'LHI', 'RBM', 'RHI']);
      }
    });

    describe('with a modifier chosen as for any other press', () => {
      const shift: Binding = { kind: 'mod', mod: 'LSHIFT' };
      const morph: Binding = {
        kind: 'mod_morph',
        mods: ['LSHIFT'],
        default: kp('3'),
        morphed: tog('num'),
      };

      it.each(['fold', 'model'] as const)('of those that give it (%s)', (caseMode) => {
        // R0 taps a one-shot Shift, which the letter would take; LHI holds one.
        const layout = oneWay(
          { RBM: morph },
          {},
          { R0: { kind: 'sk', mod: 'LSHIFT' }, LHI: shift },
        );
        const t = run(layout, '1a', { ...fold, caseMode });
        expect(t.missing).toEqual({});
        expect(t.keys).toEqual(['RBR', 'RHI', 'LHI', 'RBM', 'RHI']);
      });

      it('never on the key that reaches the layer', () => {
        // L1 taps for `nav`, where the way out is, and holds Shift, as LHI does.
        const both: Binding = { kind: 'hold_tap', tap: { kind: 'sl', layer: 'nav' }, hold: shift };
        const layout = oneWay({}, {}, { L1: both, LHI: shift });
        layout.layers.push({
          id: 'nav',
          bindings: { '*': { kind: 'trans' }, RHI: none, RBM: morph },
        });
        const t = run(layout, '1a');
        expect(t.missing).toEqual({});
        expect(t.keys).toEqual(['RBR', 'RHI', 'LHI', 'L1', 'RBM', 'RHI']);
      });

      it('whatever was tried before', () => {
        // The other `:` is Shift and `;` on `sym`: L1 is all that reaches it and all that holds Shift.
        const both: Binding = { kind: 'hold_tap', tap: { kind: 'sl', layer: 'sym' }, hold: shift };
        const layout = oneWay({ RBM: morph, RTM: none }, {}, { L1: both, RTM: kp(':') });
        const colon: Binding = { kind: 'kp', symbol: ';', shifted: ':' };
        layout.layers.push({ id: 'sym', bindings: { '*': none, RTI: colon } });
        expect(run(layout, '1a:').missing).toEqual({});
        const t = run(layout, '1:');
        expect(t.missing).toEqual({});
        expect(t.keys).toEqual(['RBR', 'RHI', 'L1', 'RBM', 'RTM']);
      });
    });

    it('a key on a layer a held key brings on', () => {
      const layout = oneWay({}, {}, { L1: { kind: 'mo', layer: 'nav' } });
      layout.layers.push({
        id: 'nav',
        bindings: { '*': { kind: 'trans' }, LHI: tog('num'), RHI: none },
      });
      const t = run(layout, '1a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'L1', 'LHI', 'RHI']);
    });

    it('a silent macro the layout declares as the way in', () => {
      const toggle: Binding = { kind: 'macro', steps: [tog('num')] };
      const activators = { num: [{ via: 'key:base/RBR' }] };
      const t = run(board({ RBR: toggle }, {}, { activators }), '1a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBR', 'RHI']);
    });

    it.each([
      ['on every layer', undefined],
      ['on the layer alone', ['num']],
    ])('a typing combo that fires %s', (_, layers) => {
      const combo = { id: 'off', keys: ['LBI', 'LBM'], binding: tog('num'), layers };
      const t = run(oneWay({}, { combos: [combo] }), '1a');
      expect(t.missing).toEqual({});
      expect(t.keys.slice(-2)).toEqual(['combo:off', 'RHI']);
    });

    it('not a combo that is a command', () => {
      const combos: Layout['combos'] = [
        { id: 'off', keys: ['LBI', 'LBM'], binding: tog('num'), role: 'command' },
      ];
      expect(run(oneWay({}, { combos }), '1a').missing).toEqual({ a: 1 });
    });
  });

  it('is left by the way that presses the fewest keys, then the one that costs the word least', () => {
    // A combo of two keys, and a key: the key.
    const combos: Layout['combos'] = [{ id: 'off', keys: ['LBI', 'LBM'], binding: tog('num') }];
    expect(run(board({}, {}, { combos }), '1a').keys).toEqual(['RBR', 'RHI', 'RBR', 'RHI']);
    // RBI and LBI turn it off alike; RBI is the finger of `1` and of `a`, LBI is not.
    const two = board({}, { RBR: { kind: 'none' }, RBI: tog('num'), LBI: tog('num') });
    expect(run(two, '1a').keys).toEqual(['RBR', 'RHI', 'LBI', 'RHI']);
  });

  it('is left with no other layer turned on rather than for one, whatever the finger', () => {
    // LBI switches to `nav`, which has no way out and hides `b`; RBI, the finger of `1`, toggles.
    const none: Binding = { kind: 'none' };
    const layout = board({}, { RBR: none, RBI: tog('num'), LBI: { kind: 'to', layer: 'nav' } });
    layout.layers.push({ id: 'nav', bindings: { '*': { kind: 'trans' }, RHM: none, RBR: none } });
    const t = run(layout, '1ab');
    expect(t.missing).toEqual({});
    expect(t.keys).toEqual(['RBR', 'RHI', 'RBI', 'RHI', 'RHM']);
  });

  describe('is stayed on', () => {
    it('for what it types, and what shows through it', () => {
      const t = run(board({ LHI: kp('d'), RBM: kp(',') }, { LBM: kp(',') }), '12,d1');
      expect(t.missing).toEqual({});
      expect(t.keys.filter((k) => k === 'RBR')).toHaveLength(1);
    });

    it('for a pair of letters it types, over a macro for the pair it hides', () => {
      const layout = board(
        { LHI: kp('q'), LHM: kp('u'), LHR: { kind: 'macro', symbols: 'qu' } },
        { LHR: kp('3') },
      );
      expect(run(layout, '1qu')).toMatchObject({
        out: '1qu',
        keys: ['RBR', 'RHI', 'LHI', 'LHM'],
      });
    });
  });

  describe('is left for a macro it hides', () => {
    const macro = (...steps: Binding[]): Binding => ({ kind: 'macro', steps });

    it('that types several characters', () => {
      const layout = board({ LHR: { kind: 'macro', symbols: 'qu' } }, { LHR: kp('3') });
      const t = run(layout, '1qu');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBR', 'LHR']);
    });

    it('that types a mark and the space, alone or over the mark on a key of its own', () => {
      const comma = macro(kp(','), kp(' '));
      const alone = run(board({ LHR: comma }, { LHR: kp('3') }), '1, a');
      expect(alone.missing).toEqual({});
      expect(alone.out).toBe('1, a');
      expect(alone.keys).toEqual(['RBR', 'RHI', 'RBR', 'LHR', 'RHI']);
      const both = run(board({ LHR: comma, LHM: kp(',') }, { LHR: kp('3'), LHM: kp('4') }), '1, a');
      expect(both.keys).toEqual(alone.keys);
    });
  });

  describe('with others', () => {
    const none: Binding = { kind: 'none' };
    const trans: Binding = { kind: 'trans' };

    it('is left one after another where two hide the character', () => {
      // `sym` is over `num`, and each hides `a`.
      const layout = board({ RBI: tog('sym') });
      layout.layers.push({ id: 'sym', bindings: { '*': trans, RHI: kp('('), RHM: none } });
      const t = run(layout, '1(a');
      expect(t.missing).toEqual({});
      expect(t.out).toBe('1(a');
      expect([...t.keys.slice(-3, -1)].sort()).toEqual(['RBI', 'RBR']);
      // `2` is hidden by `sym` alone: `num` stays on.
      expect(run(layout, '1(2').keys.slice(-2)).toEqual(['RBI', 'RHM']);
    });

    it('is left by the cheapest route where two hide the character', () => {
      // `sym` goes off by its own key, or by one behind a held key, found first: a press more.
      const layout = board({ RBI: tog('sym'), L1: { kind: 'mo', layer: 'nav' } });
      layout.layers.splice(1, 0, { id: 'nav', bindings: { '*': trans, LHI: tog('sym') } });
      layout.layers.push({
        id: 'sym',
        bindings: { '*': trans, RHI: kp('('), RBR: none, RBI: none, RBM: tog('sym') },
      });
      const t = run(layout, '1(a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'RHI', 'RBI', 'RHI', 'RBM', 'RBR', 'RHI']);
    });

    it('is left with a layer key let go, where what it holds hides the way out', () => {
      // `sym` goes off by LHI on `nav`, which L1 holds, and `nav` has `x` over the key for `num`.
      const layout = board({ RBI: tog('sym'), L1: { kind: 'mo', layer: 'nav' } });
      layout.layers.push(
        { id: 'sym', bindings: { '*': trans, RHI: kp('('), RBR: none, RBI: none } },
        { id: 'nav', bindings: { '*': trans, LHI: tog('sym'), RHI: none, RBR: kp('x') } },
      );
      const t = run(layout, '1(abc');
      expect(t.missing).toEqual({});
      expect(t.out).toBe('1(abc');
      expect(t.keys.slice(3)).toEqual(['RHI', 'L1', 'LHI', 'RBR', 'RHI', 'RHM', 'RHR']);
    });

    it('is not left round and round where two switches lead only to each other', () => {
      const layout = board(
        { RBR: { kind: 'to', layer: 'num' } },
        { RBR: { kind: 'to', layer: 'sym' } },
      );
      layout.layers.push({
        id: 'sym',
        bindings: { '*': trans, RHI: kp('('), RBR: { kind: 'to', layer: 'num' } },
      });
      const t = run(layout, '1a(a1');
      expect(t.missing).toEqual({ a: 2 });
      expect(t.out).toBe('1(1');
    });

    it('goes off with the layer it is a condition of', () => {
      // `both` is on while `num` and `sym` are, and hides `a`.
      const layout = board({ RBI: tog('sym') }, { RHI: trans });
      layout.layers.push(
        { id: 'sym', bindings: { '*': trans } },
        { id: 'both', bindings: { '*': trans, RHI: kp('%') } },
      );
      layout.conditionalLayers = [{ if: ['num', 'sym'], then: 'both' }];
      const t = run(layout, '%a');
      expect(t.missing).toEqual({});
      expect(t.keys).toHaveLength(5);
    });

    it('is left under a one-shot layer that firmware lets expire', () => {
      // The macro arms `arm`, which hides every key but the way out.
      const arm: Binding = {
        kind: 'macro',
        symbols: '3',
        then: [{ kind: 'sl', layer: 'arm' }],
      };
      const layout = board({}, { LHI: arm });
      layout.layers.push({ id: 'arm', bindings: { '*': none, RBR: trans } });
      const t = run(layout, '3a');
      expect(t.missing).toEqual({});
      expect(t.out).toBe('3a');
      // Hidden by the armed layer, the way out is there once that has expired.
      layout.layers[2].bindings = { '*': none };
      const hidden = run(layout, '3abab');
      expect(hidden.missing).toEqual({});
      expect(hidden.keys).toEqual(['RBR', 'LHI', 'RBR', 'RHI', 'RHM', 'RHI', 'RHM']);
    });

    it('is left under one that a way out looked at first would use up', () => {
      // On `arm` LBI switches to `dead`, which has no way out. RBR is there once `arm` has expired.
      const arm: Binding = {
        kind: 'macro',
        symbols: '3',
        then: [{ kind: 'sl', layer: 'arm' }],
      };
      const layout = board({}, { LHI: arm });
      layout.layers.push(
        { id: 'arm', bindings: { '*': none, LBI: { kind: 'to', layer: 'dead' } } },
        { id: 'dead', bindings: { '*': none } },
      );
      const t = run(layout, '3a');
      expect(t.missing).toEqual({});
      expect(t.keys).toEqual(['RBR', 'LHI', 'RBR', 'RHI']);
    });

    it('is never left by a press that is not counted', () => {
      // Four layers hide `a`, one more than are left for a character. L1 arms `nav`, whose switch to
      // the base layer each of the four hides.
      const keys = ['LTR', 'LTM', 'LTI', 'LTC'];
      const layout = board({
        ...Object.fromEntries(keys.map((key, i) => [key, tog(`t${i}`)])),
        L1: { kind: 'sl', layer: 'nav' },
      });
      layout.layers.push(
        { id: 'nav', bindings: { '*': trans, LBI: { kind: 'to', layer: 'base' } } },
        ...keys.map((_, i) => ({
          id: `t${i}`,
          bindings: { '*': trans, RHI: none, LBI: none, [`RT${'IMRP'[i]}`]: kp('wxyz'[i]) },
        })),
      );
      const t = run(layout, 'wxyza');
      expect(t.missing).toEqual({ a: 1 });
      expect(t.out).toBe('wxyz');
      expect(t.keys).toHaveLength(8);
    });
  });

  it('is left with a capital pending, which firmware lets expire', () => {
    const layout = board({ L0: { kind: 'sentence_space' } }, { LHI: kp('.') });
    const t = run(layout, '1. a');
    expect(t.missing).toEqual({});
    expect(t.out).toBe('1. a');
  });

  describe('with no way out', () => {
    const stuck = board({}, { RBR: { kind: 'none' } });

    it('hides the character, which is reported missing, and stays as it was', () => {
      const t = run(stuck, '1a2b1');
      expect(t.missing).toEqual({ a: 1, b: 1 });
      expect(t.keys).toEqual(['RBR', 'RHI', 'RHM', 'RHI']);
    });

    it('stays as it was for a character that is on no layer', () => {
      const t = run(board(), '1ψ2');
      expect(t.missing).toEqual({ ψ: 1 });
      expect(t.keys).toEqual(['RBR', 'RHI', 'RHM']);
    });

    it('takes no time to speak of over a long text it hides', () => {
      // Ten layers to toggle, each leaving nine others to try; `a` is hidden by `num` throughout.
      const spare = ['LTP', 'LTR', 'LTM', 'LTI', 'LTC', 'LHP', 'LHR', 'LHM', 'LHI', 'LHC'];
      const layout = board(Object.fromEntries(spare.map((key, i) => [key, tog(`x${i}`)])), {
        RBR: { kind: 'none' },
      });
      layout.layers.push(
        ...spare.map((_, i) => ({
          id: `x${i}`,
          bindings: { '*': { kind: 'trans' } as Binding, RTI: kp('defghijkln'[i]) },
        })),
      );
      const started = performance.now();
      const t = simulate(compileLayout(layout), `1defghijkln${'ab'.repeat(20_000)}`, fold);
      expect(t.coverage.unproducible.get('a')).toBe(20_000);
      expect(performance.now() - started).toBeLessThan(5000);
    });
  });
});
