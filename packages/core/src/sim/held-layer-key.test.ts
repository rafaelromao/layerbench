import { describe, expect, it } from 'vitest';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { explain, simulate } from './resolver.js';

/**
 * A key held for a layer presses nothing else until it is let go, and nor does the other thumb of a
 * hand whose thumb holds one.
 */

const kp = (symbol: string, shifted?: string): Binding => ({ kind: 'kp', symbol, shifted });
const mo = (layer: string): Binding => ({ kind: 'mo', layer });
const sl = (layer: string): Binding => ({ kind: 'sl', layer });
const to = (layer: string): Binding => ({ kind: 'to', layer });
const tog = (layer: string): Binding => ({ kind: 'tog', layer });
const tapHold = (tap: Binding, hold: Binding): Binding => ({ kind: 'hold_tap', tap, hold });
const none: Binding = { kind: 'none' };
const sticky: Binding = { kind: 'sk', mod: 'LSHIFT' };
const shift: Binding = { kind: 'mod', mod: 'LSHIFT' };
/** A key that does nothing without Shift. */
const withShift = (morphed: Binding): Binding => ({
  kind: 'mod_morph',
  mods: ['LSHIFT'],
  default: none,
  morphed,
});

/** The base layer, and others over it in the order given, transparent but for what they are given. */
function board(
  base: Record<string, Binding>,
  layers: Record<string, Record<string, Binding>>,
): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Held layer keys',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      { id: 'base', bindings: { L0: kp(' '), ...base } },
      ...Object.entries(layers).map(([id, bindings]) => ({
        id,
        bindings: { '*': { kind: 'trans' } as Binding, ...bindings },
      })),
    ],
  };
}

/** The presses as `L1↓` held, `L1↑` let go and `L1` tapped, none of them one no hand can make. */
function press(layout: Layout, text: string, caseMode: 'fold' | 'model' = 'fold') {
  const compiled = compileLayout(layout);
  const t = explain(compiled, text, { caseMode, crossWord: 'reset' });
  const thumbs = new Map(compiled.keys.filter((k) => k.thumb).map((k) => [k.id, k.hand]));
  const down = new Set<string>();
  for (const { key, kind } of t.steps) {
    if (kind === 'hold_release') {
      down.delete(key);
      continue;
    }
    const beside = [...down].filter((k) => thumbs.has(key) && thumbs.get(k) === thumbs.get(key));
    expect([key, down.has(key), beside]).toEqual([key, false, []]);
    if (kind === 'hold_press') down.add(key);
  }
  const mark = { hold_press: '↓', hold_release: '↑' } as Record<string, string>;
  return {
    keys: t.steps.map((s) => s.key + (mark[s.kind] ?? '')).join(' '),
    out: t.steps.map((s) => s.symbols).join(''),
    missing: Object.fromEntries(t.coverage.unproducible),
  };
}

const typed = (text: string, keys: string) => ({ keys, out: text, missing: {} });

describe('a key held for a layer', () => {
  describe('is let go before', () => {
    it('it types a character of its own', () => {
      const layout = board({ LHI: tapHold(kp('a'), mo('nav')) }, { nav: { RHI: kp('1') } });
      expect(press(layout, '1a')).toEqual(typed('1a', 'LHI↓ RHI LHI↑ LHI'));
    });

    it('the other thumb of its hand types one', () => {
      const layout = board({ R1: mo('nav'), R0: kp('e') }, { nav: { LHI: kp('1') } });
      expect(press(layout, '1e')).toEqual(typed('1e', 'R1↓ LHI R1↑ R0'));
    });

    it('it types the space, and is held again after it', () => {
      const layout = board({ L0: tapHold(kp(' '), mo('nav')) }, { nav: { RHI: kp('1') } });
      expect(press(layout, '1 1').keys).toBe('L0↓ RHI L0↑ L0 L0↓ RHI L0↑');
    });

    it('the other thumb types the space', () => {
      const layout = board({ L1: mo('nav') }, { nav: { RHI: kp('1') } });
      expect(press(layout, '1 1').keys).toBe('L1↓ RHI L1↑ L0 L1↓ RHI L1↑');
    });

    it.each([
      ['holds', mo('sym'), 'R0↓ LHM R0↑'],
      ['taps a one-shot to', sl('sym'), 'R0 LHM'],
      ['toggles', tog('sym'), 'R0 LHM'],
    ])('the other thumb %s another layer', (_, way, keys) => {
      const layout = board(
        { R1: mo('num'), R0: way },
        { num: { LHI: kp('1') }, sym: { LHM: kp('(') } },
      );
      expect(press(layout, '1(')).toEqual(typed('1(', `R1↓ LHI R1↑ ${keys}`));
    });

    it('it taps a one-shot Shift, and is held again after it', () => {
      const layout = board({ L1: tapHold(sticky, mo('nav')) }, { nav: { RHI: kp(';', ':') } });
      for (const caseMode of ['fold', 'model'] as const)
        expect(press(layout, ';:', caseMode)).toEqual(typed(';:', 'L1↓ RHI L1↑ L1 L1↓ RHI L1↑'));
    });

    it('the other thumb holds Shift', () => {
      const layout = board({ R1: mo('nav'), R0: shift, LHM: kp('a') }, { nav: { LHI: kp('1') } });
      expect(press(layout, '1A', 'model')).toEqual(typed('1A', 'R1↓ LHI R1↑ R0↓ LHM R0↑'));
    });

    it('the other thumb repeats a character', () => {
      const layout = board(
        { L1: mo('nav'), L0: { kind: 'key_repeat' }, LHP: kp(' ') },
        { nav: { RHI: kp('1') } },
      );
      layout.keys.space = 'LHP';
      expect(press(layout, '11')).toEqual(typed('11', 'L1↓ RHI L1↑ L0'));
    });

    it('the first way of a typing path, which stays the first', () => {
      const layout = board({ R1: mo('nav'), R0: kp('e'), LHM: kp('e') }, { nav: { LHI: kp('1') } });
      layout.typingPaths = { e: [{ producer: 'direct:base/R0' }, { producer: 'direct:base/LHM' }] };
      expect(press(layout, '1e')).toEqual(typed('1e', 'R1↓ LHI R1↑ R0'));
    });
  });

  it('stays held through what it is not in the way of', () => {
    const layout = board({ L1: mo('nav'), RHR: kp('a') }, { nav: { RHI: kp('1'), RHM: kp('2') } });
    expect(press(layout, '112a1')).toEqual(typed('112a1', 'L1↓ RHI RHI RHM RHR RHI L1↑'));
  });

  it('stays held for a key within reach over one that costs as much and is not', () => {
    const nav = { LHM: kp('1'), LBP: kp('e') };
    const layout = board({ R1: mo('nav'), R0: kp('e') }, { nav });
    expect(press(layout, '1e1')).toEqual(typed('1e1', 'R1↓ LHM LBP LHM R1↑'));
  });

  describe('stays held over a way that lets go of it on the way', () => {
    // RHI on `nav`, which LHI holds, taps `sym`, and `(` is on LHI there.
    const layers = (sym: Record<string, Binding>) => ({
      nav: { RHM: kp('1'), RHI: sl('sym') },
      sym: { LHI: kp('('), ...sym },
    });

    it('for a key within reach', () => {
      const layout = board({ LHI: mo('nav') }, layers({ LBM: kp('(') }));
      expect(press(layout, '1(1')).toEqual(typed('1(1', 'LHI↓ RHM RHI LBM RHM LHI↑'));
    });

    it('for a combo of as many keys', () => {
      const layout = board({ LHI: mo('nav') }, layers({}));
      layout.combos = [{ id: 'c', keys: ['LBM', 'LBR'], binding: kp('(') }];
      expect(press(layout, '1(1')).toEqual(typed('1(1', 'LHI↓ RHM combo:c RHM LHI↑'));
    });
  });

  describe('leaves a tap to the key within reach that makes it as well', () => {
    it.each([
      ['toggles', tog('nav')],
      ['switches to', to('nav')],
    ])('where another %s the layer it is on', (_, way) => {
      // L0 holds `nav`, where L1, beside it, and R1 tap `sym`. R0 brings `nav` on for either.
      const layout = board(
        { L0: tapHold(kp(' '), mo('nav')), R0: way, RHM: kp('a'), RHR: kp('b') },
        { nav: { L1: sl('sym'), R1: sl('sym'), RHM: kp('2') }, sym: { LHM: kp(')') } },
      );
      expect(press(layout, 'b)a')).toEqual(typed('b)a', 'RHR L0↓ R1 LHM L0↑ RHM'));
    });

    it('for a one-shot Shift', () => {
      // `{` is three presses away on `sym`, L1 toggling it with Shift, and three on `far`.
      const layout = board(
        { R0: mo('nav'), LBP: sl('way') },
        {
          nav: { RHI: kp('1'), L1: withShift(tog('sym')), R1: sticky, RHR: sticky },
          way: { LBR: sl('far') },
          far: { RHI: kp('{') },
          sym: { RHM: kp('{') },
        },
      );
      expect(press(layout, '1{')).toEqual(typed('1{', 'R0↓ RHI RHR L1 RHM R0↑'));
    });
  });

  it('is not let go for a Shift that a key within reach holds as well', () => {
    // On `nav`, which R0 holds, R1 beside it and RHR hold Shift, and RHR taps a one-shot, for LBI.
    const layout = board(
      { R0: mo('nav') },
      {
        nav: { RHM: kp('4'), R1: shift, RHR: tapHold(sticky, shift), LBI: withShift(tog('sym')) },
        sym: { LHI: kp('g'), LHM: tog('sym'), LBM: sl('sym') },
      },
    );
    expect(press(layout, '4g')).toEqual(typed('4g', 'R0↓ RHM RHR↓ LBI RHR↑ LHI R0↑'));
  });

  it('is not let go for a way that can be pressed as it comes', () => {
    // On `nav`, which R0 holds, LBM and R1 beside it hold Shift, for RBR to toggle `sym`.
    const layout = board(
      { R0: mo('nav'), RBM: sl('sym') },
      {
        nav: { LHI: kp('3'), LBM: shift, R1: shift, RBR: withShift(tog('sym')) },
        sym: { RBI: kp('&') },
      },
    );
    expect(press(layout, '3&')).toEqual(typed('3&', 'R0↓ LHI LBM↓ RBR LBM↑ RBI R0↑'));
  });

  it('leaves Shift to a key within reach', () => {
    // On `nav`, which R0 holds, R1 beside it and RHR tap a one-shot Shift, which L1 toggles `sym` by.
    const layout = board(
      { R0: mo('nav') },
      {
        nav: { RHI: kp('1'), L1: withShift(tog('sym')), R1: sticky, RHR: sticky },
        sym: { RHM: kp('[', '{') },
      },
    );
    for (const caseMode of ['fold', 'model'] as const)
      expect(press(layout, '1{', caseMode)).toEqual(typed('1{', 'R0↓ RHI RHR L1 RHM R0↑'));
  });

  it('leaves Shift for a tapped layer to a key within reach', () => {
    // On `nav`, which R0 holds, R1 beside it taps a one-shot Shift and LBM holds one.
    const layout = board(
      { L1: tapHold(sticky, mo('sym')), R0: mo('nav'), R1: sticky },
      {
        nav: { RHM: kp('5'), RBR: sl('sym'), LBM: tapHold(sl('sym'), shift), L1: none },
        sym: { RBR: kp('7', '&') },
      },
    );
    expect(press(layout, '5&', 'model')).toEqual(typed('5&', 'R0↓ RHM LBM↓ RBR RBR LBM↑ R0↑'));
  });

  describe('is typed with as it comes over a way that cannot be, of as many presses', () => {
    it('one that would leave a layer on', () => {
      // `1` is on RHI, and on L0 beside the L1 that holds `nav`, which RHM toggles as well.
      const base = { L1: mo('nav'), RHM: tog('nav'), LHM: kp('a') };
      const nav = { L0: kp('1'), RHI: kp('1'), LHM: none };
      expect(press(board(base, { nav: { ...nav, RHM: none } }), '1a')).toEqual(
        typed('1a', 'L1↓ RHI L1↑ LHM'),
      );
      expect(press(board(base, { nav }), '1a1a')).toEqual(
        typed('1a1a', 'L1↓ RHI L1↑ LHM L1↓ RHI L1↑ LHM'),
      );
    });

    it.each([
      ['LHI', 'LHM'],
      ['L1', 'L0'],
    ])('a combo that %s, held, is one key of', (held, other) => {
      const layout = board({ [held]: mo('nav') }, { nav: { RHI: kp('1'), RHM: kp('(') } });
      layout.keys.space = 'LHP';
      layout.combos = [{ id: 'c', keys: [held, other], binding: kp('(') }];
      expect(press(layout, '1(1')).toEqual(typed('1(1', `${held}↓ RHI RHM RHI ${held}↑`));
    });

    it('a combo on a layer that a key of it holds', () => {
      // LHM toggles `nav` as well, for the combo of LTI and the R0 that holds it.
      const layout = board({ R0: mo('nav'), LHM: tog('nav') }, { nav: { LBI: kp('&') } });
      layout.combos = [{ id: 'c', keys: ['LTI', 'R0'], binding: kp('&'), layers: ['nav'] }];
      expect(press(layout, '&&')).toEqual(typed('&&', 'R0↓ LBI LBI R0↑'));
    });

    it('one that would let go of the key it held itself', () => {
      const layout = board(
        { R1: mo('nav') },
        { nav: { LHI: sl('sym') }, sym: { R0: kp('('), LHM: kp('(') } },
      );
      expect(press(layout, '((')).toEqual(typed('((', 'R1↓ LHI LHM LHI LHM R1↑'));
    });
  });

  describe('is let go alone, where another is held that is not in the way', () => {
    it('for the space', () => {
      const layout = board(
        { L1: mo('num'), R1: mo('sym') },
        { num: {}, sym: { LHR: kp('(') }, both: { LHI: kp('y') } },
      );
      layout.conditionalLayers = [{ if: ['num', 'sym'], then: 'both' }];
      expect(press(layout, 'y (').keys).toBe('L1↓ R1↓ LHI L1↑ L0 LHR R1↑');
    });

    it.each([
      ['the other thumb', 'R1', 'L1', 'R0'],
      ['the key itself', 'LHI', 'RHI', 'LHI'],
    ])('for a character on %s, two layers up', (_, first, second, last) => {
      const layout = board(
        { [first]: mo('nav') },
        { nav: { [second]: mo('sym') }, sym: { [last]: kp('x') } },
      );
      const keys = `${first}↓ ${second}↓ ${first}↑ ${last} ${second}↑`;
      expect(press(layout, 'x')).toEqual(typed('x', keys));
    });

    it('for a character its layer covers', () => {
      // R1 holds `sym`, over `nav`, which RHI holds there.
      const layout = board(
        { LHI: tapHold(kp('a'), mo('nav')), R1: mo('sym') },
        { nav: { LHI: kp('-') }, sym: { RHI: mo('nav'), LHI: kp('(') } },
      );
      expect(press(layout, '-')).toEqual(typed('-', 'R1↓ RHI↓ R1↑ LHI RHI↑'));
    });

    it('for a character of the layer the other holds', () => {
      const layout = board(
        { R1: mo('nav'), LHI: mo('sym') },
        { nav: { LHM: kp('1') }, sym: { LHR: kp('('), R0: kp('x') } },
      );
      expect(press(layout, '1(x')).toEqual(typed('1(x', 'R1↓ LHM LHI↓ LHR R1↑ R0 LHI↑'));
    });
  });

  it('stays held where another key makes the tap it would make', () => {
    const nav = { RHM: kp('1'), LHI: sl('sym'), RHI: sl('sym') };
    const layout = board({ LHI: mo('nav') }, { nav, sym: { RTI: kp('(') } });
    expect(press(layout, '1(')).toEqual(typed('1(', 'LHI↓ RHM RHI RTI LHI↑'));
  });

  describe('with a character of its layer on it', () => {
    const nav = { LBI: kp('('), LHM: kp('-') };

    it('leaves the layer to another key that holds it', () => {
      const layout = board({ LHM: mo('nav'), RHM: mo('nav') }, { nav });
      expect(press(layout, '-')).toEqual(typed('-', 'RHM↓ LHM RHM↑'));
      expect(press(layout, '(-')).toEqual(typed('(-', 'LHM↓ LBI LHM↑ RHM↓ LHM RHM↑'));
    });

    it.each([
      ['switches to it', to('nav')],
      ['toggles it', tog('nav')],
    ])('leaves it to one that %s', (_, way) => {
      const layout = board({ LHM: mo('nav'), RBR: way }, { nav });
      expect(press(layout, '-')).toEqual(typed('-', 'RBR LHM'));
      expect(press(layout, '(-')).toEqual(typed('(-', 'LHM↓ LBI LHM↑ RBR LHM'));
    });

    it('leaves it to another where a combo that types on the layer has it for a key', () => {
      const layout = board({ L1: mo('nav'), RBR: to('nav') }, { nav });
      layout.combos = [{ id: 'c', keys: ['LTI', 'L1'], binding: kp('x'), layers: ['nav'] }];
      expect(press(layout, '(x')).toEqual(typed('(x', 'L1↓ LBI L1↑ RBR combo:c'));
    });

    it('passes over one that leaves a Shift for the character', () => {
      // RHM toggles `nav` with Shift, which R0 taps and `-` would take.
      const layout = board(
        { LHM: mo('nav'), RHM: withShift(tog('nav')), R0: sticky, RBR: to('nav') },
        { nav: { LBI: kp('('), LHM: kp('-', '+') } },
      );
      expect(press(layout, '(-')).toEqual(typed('(-', 'LHM↓ LBI LHM↑ RBR LHM'));
    });

    it('does not type it where there is none, and goes on', () => {
      const layout = board({ LHM: mo('nav') }, { nav });
      expect(press(layout, '(-(')).toEqual({
        keys: 'LHM↓ LBI LHM↑ LHM↓ LBI LHM↑',
        out: '((',
        missing: { '-': 1 },
      });
    });
  });

  describe('for one of two layers held together', () => {
    const both = (base: Record<string, Binding>, on: Record<string, Binding>): Layout => ({
      ...board(base, { num: {}, sym: {}, both: on }),
      conditionalLayers: [{ if: ['num', 'sym'], then: 'both' }],
    });

    it('leaves its layer to another key where the character is on it', () => {
      const layout = both({ L1: mo('num'), R0: mo('num'), LHI: mo('sym') }, { L1: kp('x') });
      expect(press(layout, 'x')).toEqual(typed('x', 'R0↓ LHI↓ L1 R0↑ LHI↑'));
    });

    it('leaves it to another where one thumb would hold both', () => {
      const layout = both({ R1: mo('num'), R0: mo('sym'), LBI: mo('sym') }, { LHM: kp('x') });
      expect(press(layout, 'x')).toEqual(typed('x', 'R1↓ LBI↓ LHM R1↑ LBI↑'));
    });

    it('takes a key within reach for the second, whichever comes first', () => {
      // `sym` has nothing on L1, so `num` goes first; L0, beside it, is the first key for `sym`.
      const layout = {
        ...board(
          { L1: mo('num'), L0: mo('sym'), R1: mo('sym') },
          { num: { RHM: kp('1') }, sym: { L1: none }, both: { RHI: kp('y') } },
        ),
        conditionalLayers: [{ if: ['num', 'sym'], then: 'both' }],
      };
      layout.keys.space = 'LHP';
      expect(press(layout, 'y')).toEqual(typed('y', 'L1↓ R1↓ RHI L1↑ R1↑'));
      expect(press(layout, '1y')).toEqual(typed('1y', 'L1↓ RHM R1↓ RHI L1↑ R1↑'));
    });

    it.each([
      ['num', '1@', 'L1↓ R1↓ RHI R1↑ R0↓ RHM R0↑ L1↑'],
      ['sym', '1#', 'L1↓ R1↓ RHI L1↑ L0↓ LHM L0↑ R1↑'],
    ])('lets go of the other alone for a Shift on %s, beside it', (_, text, keys) => {
      // L0 and R0 hold Shift on either, beside L1 and R1, which hold them.
      const shifts = { L0: shift, R0: shift };
      const layout = {
        ...board(
          { L1: mo('num'), R1: mo('sym') },
          {
            num: { ...shifts, RHM: kp('2', '@') },
            sym: { ...shifts, LHM: kp('3', '#') },
            both: { RHI: kp('1') },
          },
        ),
        conditionalLayers: [{ if: ['num', 'sym'], then: 'both' }],
      };
      expect(press(layout, text, 'model')).toEqual(typed(text, keys));
    });

    it('types nothing there where only one thumb holds both', () => {
      const layout = both({ R1: mo('num'), R0: mo('sym') }, { LHM: kp('x') });
      expect(press(layout, 'x')).toEqual({ keys: '', out: '', missing: { x: 1 } });
    });
  });

  describe('on the way to another layer is let go', () => {
    it('once the one-shot it reached is tapped', () => {
      const layout = board({ L1: mo('nav') }, { nav: { RHI: sl('sym') }, sym: { L1: kp('x') } });
      expect(press(layout, 'x')).toEqual(typed('x', 'L1↓ RHI L1↑ L1'));
    });

    it('where its layer covers the one it turned on', () => {
      // `nav` is under `sym`: RHM toggles it, and R0, which holds `sym`, would hold it.
      const layout = board(
        { R0: mo('sym') },
        { nav: { RHI: kp('5') }, sym: { R0: mo('nav'), RHI: kp('['), RHM: tog('nav') } },
      );
      expect(press(layout, '5')).toEqual(typed('5', 'R0↓ RHM R0↑ RHI'));
    });
  });

  describe('leaves a toggled layer', () => {
    // `num` hides the key that toggles it, and `a`, which `nav` hides too.
    const base = { RHI: kp('a'), RBR: tog('num'), L1: mo('nav') };
    const num = { RHI: kp('1'), RBR: none };

    it('by another key that holds the layer of the way out', () => {
      const layout = board({ ...base, R0: mo('nav') }, { num, nav: { L1: tog('num'), RHI: none } });
      expect(press(layout, '1a')).toEqual(typed('1a', 'RBR RHI R0↓ L1 R0↑ RHI'));
    });

    it('by a way out that can be pressed as it comes over one that cannot', () => {
      // On `num`, R1 holds `nav` and R0 toggles it. There LHI toggles `num`, and R0 switches to the
      // base layer: beside R1, or tapped twice.
      const layout = board(
        { RHI: kp('a'), RBR: tog('num') },
        {
          num: { RHI: kp('1'), RBR: none, R1: mo('nav'), R0: tog('nav') },
          nav: { RHI: { kind: 'trans' }, LHI: tog('num'), R0: to('base') },
        },
      );
      expect(press(layout, '1a')).toEqual(typed('1a', 'RBR RHI R1↓ LHI RHI R1↑'));
    });

    it('by a way out of fewer presses, as it comes, though it turns another layer on', () => {
      // LBI leaves `num`, and a combo toggles `nav`, for `&`: four keys. R1 holds `nav` on `num`,
      // which bring on `both`, whose LHM switches back, and then taps `nav` on `way`: five keys.
      const layout = board(
        { LBI: tog('num'), RHM: sl('way') },
        {
          num: { RBR: kp('5'), R1: mo('nav') },
          nav: { LHM: kp('&') },
          way: { R1: sl('nav') },
          both: { LHM: to('base') },
        },
      );
      layout.conditionalLayers = [{ if: ['num', 'nav'], then: 'both' }];
      layout.combos = [{ id: 'c', keys: ['LBI', 'R1'], binding: tog('nav') }];
      expect(press(layout, '5&')).toEqual(typed('5&', 'LBI RBR LBI combo:c LHM'));
    });

    it('by a way out the character can be typed from as it comes, too', () => {
      // On `num`, L1 holds `nav`, where LHI toggles `num`, and LTR toggles it with the Shift of LTP.
      // `[` is on `sym`, unchanged by Shift, which L1 taps on the base layer; a longer way is on `upper`.
      const layout = board(
        { RBR: tog('num'), L1: sl('sym'), LBM: sl('way') },
        {
          num: {
            RHI: kp('1'),
            RBR: none,
            L1: mo('nav'),
            LTP: sticky,
            LTR: withShift(tog('num')),
            LBM: none,
          },
          nav: { LHI: tog('num') },
          sym: { RHM: kp('[', '[') },
          way: { LBR: sl('upper') },
          upper: { RHI: kp('[') },
        },
      );
      expect(press(layout, '1[')).toEqual(typed('1[', 'RBR RHI LTP LTR L1 RHM'));
    });

    it('by one that cannot be pressed as it comes for fewer presses, if it turns no other on', () => {
      // LTP, LTR and LTM leave `num` as they come: three keys. On `nav`, which L1 and R0 hold, L1
      // leaves it by two, toggling it or switching to `upper`.
      const layers = (way: Binding) => ({
        num: { ...num, LTP: sl('one') },
        one: { LTR: sl('two') },
        two: { LTM: tog('num') },
        nav: { L1: way, RHI: none },
        upper: {},
      });
      const keys = { ...base, R0: mo('nav') };
      expect(press(board(keys, layers(tog('num'))), '1a')).toEqual(
        typed('1a', 'RBR RHI R0↓ L1 R0↑ RHI'),
      );
      expect(press(board(keys, layers(to('upper'))), '1a')).toEqual(
        typed('1a', 'RBR RHI LTP LTR LTM RHI'),
      );
    });

    it('by the same one whatever other way out comes last', () => {
      // As above, and LBI, one key, switches to `upper`, which nothing leaves.
      const layout = board(
        { ...base, R0: mo('nav') },
        {
          num: { ...num, LTP: sl('one'), LBI: to('upper') },
          one: { LTR: sl('two') },
          two: { LTM: tog('num') },
          nav: { L1: tog('num'), RHI: none },
          upper: { RBR: none, LBI: none, L1: none, R0: none },
        },
      );
      expect(press(layout, '1a1')).toEqual(typed('1a1', 'RBR RHI R0↓ L1 R0↑ RHI RBR RHI'));
    });

    it('by a second way out where a thumb holds its layer beside the first', () => {
      const nav = { L0: tog('num'), LHI: tog('num'), RHI: none };
      expect(press(board(base, { num, nav }), '1a')).toEqual(
        typed('1a', 'RBR RHI L1↓ LHI L1↑ RHI'),
      );
    });

    it('by one key, not by a longer way with one that also holds Shift', () => {
      // On `num`, RHR and RBR tap `nav`, RHR holding Shift, and L1 switches to it.
      const layout: Layout = {
        ...board(
          { RBM: kp('e'), L1: mo('nav') },
          {
            nav: { R0: tog('num') },
            sym: {},
            num: {
              RHM: kp('1'),
              RHR: tapHold(sl('nav'), shift),
              RBR: sl('nav'),
              RBM: none,
              L1: to('nav'),
              R0: withShift(tog('sym')),
            },
            both: { R0: to('base') },
          },
        ),
        conditionalLayers: [{ if: ['nav', 'sym'], then: 'both' }],
      };
      expect(press(layout, '1e', 'model')).toEqual(typed('1e', 'L1↓ R0 RHM L1↑ L1 RBM'));
    });

    it('not at all where there is none, and it stays on', () => {
      const nav = { L0: tog('num'), RHI: none };
      expect(press(board(base, { num, nav }), '1a1')).toEqual({
        keys: 'RBR RHI RHI',
        out: '11',
        missing: { a: 1 },
      });
    });

    it('and one over it, letting go of what left the first', () => {
      // `sym` is over `num`: LHI on `nav` toggles it off, and L0, beside the L1 that holds `nav`, `num`.
      const layout = board(
        { ...base, RBI: tog('sym') },
        {
          num: { ...num, L0: tog('num') },
          sym: { RHI: kp('('), RBR: none, RBI: none, L0: none },
          nav: { LHI: tog('sym'), RHI: none },
        },
      );
      expect(press(layout, '1(a')).toEqual(typed('1(a', 'RBR RHI RBI RHI L1↓ LHI L1↑ L0 RHI'));
    });
  });

  it('is let go after a tap that the word still weighs on every key', () => {
    // LHM and RHI on `nav` tap `sym`. LHM is the finger of `c`, one press before.
    const layout = board(
      { L1: mo('nav'), LBM: kp('c') },
      { nav: { LHM: sl('sym'), RHI: sl('sym') }, sym: { L1: kp('x') } },
    );
    expect(press(layout, 'cx')).toEqual(typed('cx', 'LBM L1↓ RHI L1↑ L1'));
  });

  it('stands in for no tap made while it was held', () => {
    // R0 and LBM on `sym` switch to `nav`, where R0 is held for it: R0 is let go after the switch.
    const layout = board(
      { R0: mo('sym') },
      { nav: { R0: mo('nav'), RBR: kp('2') }, sym: { R0: to('nav'), LBM: to('nav'), RBR: none } },
    );
    expect(press(layout, '2')).toMatchObject({ out: '2', missing: {} });
  });

  it('takes no time to speak of over a long text nobody can press', () => {
    // `x` is on the key that holds `nav`. Ten others switch to it, each on a layer it holds itself.
    const spare = ['LTP', 'LTR', 'LTM', 'LTI', 'LTC', 'RTC', 'RTI', 'RTM', 'RTR', 'RTP'];
    const layout = board(
      { LHI: mo('nav'), ...Object.fromEntries(spare.map((key, i) => [key, mo(`x${i}`)])) },
      {
        nav: { LHI: kp('x'), RHI: kp('1') },
        ...Object.fromEntries(spare.map((key, i) => [`x${i}`, { [key]: to('nav'), LHI: none }])),
      },
    );
    const started = performance.now();
    const t = simulate(compileLayout(layout), '1x'.repeat(5_000), {
      caseMode: 'fold',
      crossWord: 'reset',
    });
    expect(t.coverage.unproducible.get('x')).toBe(5_000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
