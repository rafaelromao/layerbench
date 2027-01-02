import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { eighteenKeys, HOME_ROW_MODS } from '../fixtures/boards.js';
import { FIXTURE_MIXED } from '../fixtures/index.js';
import { getGeometryPreset } from '../geometry/presets.js';
import { compileLayout } from '../layout/compile.js';
import { parseLayout } from '../layout/schema.js';
import { importTextLayout } from '../layout/text.js';
import type { Binding, Layout, Mod } from '../layout/types.js';
import { withoutFeatures } from '../layout/without.js';
import { CLASSIC_LAYOUTS } from '../layouts/classic.js';
import {
  BUNDLED_LAYOUTS,
  bundledLayout,
  withHomeRowMods,
  withNewLayoutDefaults,
} from '../layouts/index.js';
import { enumerateProducers } from './producers.js';
import { explain, simulate } from './resolver.js';

const magicRomak = bundledLayout('magic-romak')!;

const romak = bundledLayout('romak')!;

const qwerty = bundledLayout('qwerty')!;

const opts = { caseMode: 'fold' as const, crossWord: 'reset' as const };

/** A layout with the usual home row mods, for the tests that type a capital with one. */
const withMods = (layout: Layout) => withHomeRowMods(layout, HOME_ROW_MODS);

/** Whether a layout has a key that gives Shift: its shift key, or one that holds or taps it. */
function givesShift(layout: Layout): boolean {
  if (layout.keys.shift) return true;
  if (layout.combos?.some((c) => c.binding.kind === 'sk' && /SHIFT/.test(c.binding.mod)))
    return true;
  return layout.layers.some((l) =>
    Object.values(l.bindings).some((b) => {
      const key = b.kind === 'hold_tap' ? b.hold : b;
      return (key.kind === 'mod' || key.kind === 'sk') && /SHIFT/.test(key.mod);
    }),
  );
}

function trace(layout: Layout, text: string, extra: Partial<Parameters<typeof explain>[2]> = {}) {
  const compiled = compileLayout(layout);
  const r = explain(compiled, text, { ...opts, ...extra });
  return {
    ...r,
    keys: r.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key),
    out: r.steps.map((s) => s.symbols).join(''),
  };
}

describe('Romak acceptance traces', () => {
  it('ação with the ão macro enabled: a · ² · ç · ão (4 presses)', () => {
    const t = trace(magicRomak, 'ação');
    expect(t.out).toBe('ação');
    expect(t.keys).toEqual(['RHM', 'R0', 'LBM', 'LHI']);
    expect(t.presses).toBe(4);
  });

  it('ação with the ão macro disabled: a · ² · ç · ã · o (5 presses)', () => {
    const t = trace(magicRomak, 'ação', {
      typingPaths: { ão: [{ producer: 'macro:ccedil/LHI', enabled: false }] },
    });
    expect(t.out).toBe('ação');
    expect(t.keys).toEqual(['RHM', 'R0', 'LBM', 'RHI', 'RTM']);
  });

  it('açúcar needs a second alpha-2 activation (from the Ç extension thumb)', () => {
    const t = trace(magicRomak, 'açúcar');
    expect(t.out).toBe('açúcar');
    const activations = t.steps.filter((s) => s.keyKind === 'layer_tap');
    expect(activations.length).toBe(2);
    expect(t.keys).toEqual(['RHM', 'R0', 'LBM', 'L1', 'RTR', 'LBM', 'RHM', 'RHI']);
  });

  it('chave uses the adaptive key for h (after consonant) and v (after vowel): 5 presses', () => {
    const t = trace(magicRomak, 'chave');
    expect(t.out).toBe('chave');
    expect(t.keys).toEqual(['LBM', 'RBI', 'RHM', 'RBI', 'RHR']);
  });

  it('doubled letters use the repeat key when the policy says so', () => {
    const t = trace(magicRomak, 'hello');
    expect(t.out).toBe('hello');
    expect(t.keys).toEqual(['RBI', 'RHR', 'RTI', 'L1', 'RTM']);
    const t2 = trace(magicRomak, 'hello', { repeatPolicy: 'tap_twice' });
    expect(t2.keys).toEqual(['RBI', 'RHR', 'RTI', 'RTI', 'RTM']);
  });

  it('sentence case (model mode): the letter after ". " needs no shift press', () => {
    const t = trace(magicRomak, 'x. Ab', { caseMode: 'model' });
    expect(t.out).toBe('x. Ab');
    expect(t.steps.filter((s) => s.keyKind === 'shift').length).toBe(0);
    const t2 = trace(magicRomak, 'Ab', { caseMode: 'model' });
    expect(t2.out).toBe('Ab');
    expect(t2.steps.filter((s) => s.keyKind === 'shift').length).toBe(1);
  });

  it('shifted alpha-2 twin: an uppercase accented letter holds shift, then taps the layer key', () => {
    const t = trace(magicRomak, 'É', { caseMode: 'model' });
    expect(t.out).toBe('É');
    // The thumb's one-shot Shift (R1) and then Alpha 2 (R0) is a same-finger pair: the left home
    // row Shift, held, is the cheaper way.
    expect(t.keys[0]).toBe('LHI');
    expect(t.keys).toContain('R0');
  });

  it('greedy tokenization: qu is one press', () => {
    const t = trace(magicRomak, 'quando');
    expect(t.out).toBe('quando');
    expect(t.keys).toEqual(['R0', 'LTM', 'RHM', 'LHR', 'LHP', 'RTM']);
  });

  it('a layout of letters types accents and plain letters, given the default layers', () => {
    const t = trace(withNewLayoutDefaults(qwerty, getGeometryPreset('3x5+2')), 'não é');
    expect(t.out).toBe('não é');
  });
});

describe('gated momentary holds in the resolver', () => {
  it('brings a gated mo’s gate on first, and types the target’s x through it', () => {
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'gated',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHP: { kind: 'tog', layer: 'gate' },
            LHR: { kind: 'mo', layer: 'target', requiresLayer: 'gate' },
            L0: { kind: 'kp', symbol: ' ' },
          },
        },
        { id: 'gate', bindings: {} },
        { id: 'target', bindings: { LTI: { kind: 'kp', symbol: 'x' } } },
      ],
    };
    const t = trace(layout, 'x');
    expect(t.out).toBe('x');
    // The prerequisite is pressed as an activation before the gated hold, and the hold brings
    // the target on for the key that types the x.
    expect(t.steps.some((s) => s.keyKind === 'layer_tap' && s.key === 'LHP')).toBe(true);
    const gateAt = t.keys.indexOf('LHP');
    expect(gateAt).toBeGreaterThanOrEqual(0);
    expect(t.keys.indexOf('LHR')).toBeGreaterThan(gateAt);
  });

  it('gated hold before gate: the hold is pressed before the gate when the gate hides the mo', () => {
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'gated-hold-first',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHP: { kind: 'lt', layer: 'gate', tap: { kind: 'none' } },
            LHR: { kind: 'mo', layer: 'target', requiresLayer: 'gate' },
            L0: { kind: 'kp', symbol: ' ' },
          },
        },
        // The gate's own LHR is a nontransparent different key: activating the gate first would
        // hide the base's gated mo under it.
        { id: 'gate', bindings: { LHR: { kind: 'kp', symbol: 'z' } } },
        { id: 'target', bindings: { LTI: { kind: 'kp', symbol: 'x' } } },
      ],
    };
    const t = trace(layout, 'x');
    // The gated hold must be pressed before its gate is activated, so the hold lands on the
    // base's mo binding rather than on the gate's own LHR.
    const holdAt = t.keys.indexOf('LHR');
    expect(holdAt).toBeGreaterThanOrEqual(0);
    const gateAt = t.keys.indexOf('LHP');
    expect(gateAt).toBeGreaterThanOrEqual(0);
    expect(holdAt).toBeLessThan(gateAt);
    expect(t.out).toBe('x');
  });

  it('gated hold before gate when one of the gate’s activators shares the hold’s key: the other is used', () => {
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'gated-two-gate-activators',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHP: { kind: 'tog', layer: 'gate' },
            LHR: { kind: 'mo', layer: 'target', requiresLayer: 'gate' },
            L0: { kind: 'kp', symbol: ' ' },
          },
        },
        // Another way onto the gate, at the gated hold’s own key, on a layer nothing reaches.
        { id: 'alt', bindings: { LHR: { kind: 'tog', layer: 'gate' } } },
        // The gate’s own LHR is a nontransparent different key: activating the gate first would
        // hide the base’s gated mo under it.
        { id: 'gate', bindings: { LHR: { kind: 'kp', symbol: 'z' } } },
        { id: 'target', bindings: { LTI: { kind: 'kp', symbol: 'x' } } },
      ],
    };
    const t = trace(layout, 'x');
    // The gate has two activators: LHP, and one at the hold’s own key on `alt`. Sharing the key
    // does not make the hold-first ordering impossible — LHP still brings the gate on.
    expect(t.out).toBe('x');
  });
});

describe('simulate — tables and coverage', () => {
  it('unproducible symbols are reported and act as boundaries', () => {
    const compiled = compileLayout(magicRomak);
    const r = simulate(compiled, normalizeText('ab#cd ok', opts), opts);
    // `#` is dropped by normalization; use a producible stream and check counts
    expect(r.coverage.unproducible.size).toBe(0);
    expect(r.tables.stats.words).toBe(2);
    const r2 = simulate(compiled, 'aψb', opts);
    expect(r2.coverage.unproducible.get('ψ')).toBe(1);
    expect(r2.tables.presses.ngrams('no_space', 'bigram').total).toBe(0);
  });

  it('no-space universe resets at word boundaries in reset mode; with-space includes space keys', () => {
    const compiled = compileLayout(magicRomak);
    const stream = normalizeText('ab cd', opts);
    const r = simulate(compiled, stream, opts);
    expect(r.tables.presses.ngrams('no_space', 'unigram').total).toBe(4);
    expect(r.tables.presses.ngrams('no_space', 'bigram').total).toBe(2); // K − W = 4 − 2
    expect(r.tables.presses.ngrams('with_space', 'unigram').total).toBe(5);
    expect(r.tables.presses.ngrams('with_space', 'bigram').total).toBe(4);
    const bridged = simulate(compiled, stream, { ...opts, crossWord: 'bridge' });
    expect(bridged.tables.presses.ngrams('no_space', 'bigram').total).toBe(3);
  });

  it('layer taps appear in the key stream and layer stats', () => {
    const compiled = compileLayout(magicRomak);
    const r = simulate(compiled, normalizeText('quero', opts), opts);
    expect(r.tables.stats.layer_taps).toBe(1);
    expect(r.tables.stats.keystrokes).toBe(5); // ² qu e r o
    expect(r.tables.stats.symbols).toBe(5);
  });

  it('every bundled layout simulates the fixture corpus without crashing', () => {
    const stream = normalizeText(FIXTURE_MIXED, opts);
    for (const layout of [magicRomak, romak, ...CLASSIC_LAYOUTS]) {
      const compiled = compileLayout(layout);
      const r = simulate(compiled, stream, opts);
      expect(r.tables.stats.keystrokes).toBeGreaterThan(1000);
    }
  });

  it('Magic Romak covers the whole Portuguese fixture except soft punctuation', () => {
    const compiled = compileLayout(magicRomak);
    const r = simulate(compiled, normalizeText(FIXTURE_MIXED, opts), opts);
    expect([...r.coverage.unproducible.keys()]).toEqual([]);
  });
});

describe('text import', () => {
  it('imports a cyanophage 34-character string onto 3x5+2', () => {
    const { layout, overflow } = importTextLayout("qwertyuiop-asdfghjkl;'zxcvbnm,./\\^", '3x5+2');
    const b = layout.layers[0].bindings;
    expect(b.LTP).toEqual({ kind: 'kp', symbol: 'q' });
    expect(b.RTP).toEqual({ kind: 'kp', symbol: 'p' });
    expect(overflow).toEqual(['-', "'"]);
  });

  it('imports newline rows with a thumb row', () => {
    const { layout } = importTextLayout(
      'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /\ne space',
      '3x5+2',
    );
    expect(layout.layers[0].bindings.L1).toEqual({ kind: 'kp', symbol: 'e' });
    expect(layout.keys.space).toBe('L0');
  });
});

describe('the cheapest way to type a character', () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  /** A board where `x` is on two layers: one tapped straight from the base, one through another. */
  const twoWays = (extra: Partial<Layout> = {}): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Two ways',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          R0: { kind: 'sl', layer: 'mid' },
          L1: { kind: 'sl', layer: 'zz' },
          LBP: kp('y'),
          RHI: kp('y'),
        },
      },
      { id: 'mid', bindings: { '*': { kind: 'trans' }, LHM: { kind: 'sl', layer: 'aa' } } },
      // `aa` sorts first, so taking the first way that works would go through `mid` to get here.
      { id: 'aa', bindings: { '*': { kind: 'trans' }, RHI: kp('x') } },
      { id: 'zz', bindings: { '*': { kind: 'trans' }, RHI: kp('x') } },
    ],
    ...extra,
  });

  it('takes the layer that is a press closer', () => {
    const t = trace(twoWays(), 'x');
    expect(t.keys).toEqual(['L1', 'RHI']);
    expect(t.presses).toBe(2);
  });

  it('breaks a tie in presses by Effort: a home-row key over a bottom-row pinky', () => {
    // Both are one press on the base layer; the pinky's sorts first.
    expect(trace(twoWays(), 'y').keys).toEqual(['RHI']);
  });

  it('leaves no layer key held when another way costs the same', () => {
    // Two presses either way: hold a layer and tap, or tap a one-shot layer and tap. Held, the
    // thumb would still be down through what follows, and its release can end a one-shot shift.
    const base = twoWays();
    const held: Layout = {
      ...base,
      layers: base.layers.map((l) =>
        l.id === 'base'
          ? { ...l, bindings: { ...l.bindings, R0: { kind: 'mo', layer: 'aa' } } }
          : l,
      ),
    };
    const t = trace(held, 'x');
    expect(t.keys).toEqual(['L1', 'RHI']);
    expect(t.presses).toBe(2);
  });

  it('keeps an order set by hand, whatever it costs', () => {
    const t = trace(twoWays({ typingPaths: { y: [{ producer: 'direct:base/LBP' }] } }), 'y');
    expect(t.keys).toEqual(['LBP']);
    const far = trace(twoWays({ typingPaths: { x: [{ producer: 'direct:aa/RHI' }] } }), 'x');
    expect(far.keys).toEqual(['R0', 'LHM', 'RHI']);
  });
});

describe('typing combos compete with other eligible typing paths', () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  /** `y` on the home row, and on a chord of the bottom pinky and ring, which costs more effort. */
  const withChord = (
    extra: Partial<Layout['combos'] extends (infer C)[] | undefined ? C : never> = {},
  ): Layout => ({
    format: 'layerbench/layout@1',
    name: 'A chord',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: { L0: kp(' '), R0: { kind: 'sl', layer: 'mid' }, RHI: kp('y') },
      },
      { id: 'mid', bindings: { '*': { kind: 'trans' } } },
      // No key brings it on.
      { id: 'lost', bindings: { '*': { kind: 'trans' } } },
    ],
    combos: [
      {
        id: 'c',
        keys: ['LBP', 'LBR'],
        binding: kp('y'),
        layers: ['base'],
        timeoutMs: 30,
        slowRelease: false,
        ...extra,
      },
    ],
  });

  it('prefers a single key even when a redundant combo has lower effort', () => {
    expect(trace(withChord(), 'y').keys).toEqual(['RHI']);
    const layout = withChord({ keys: ['LHM', 'LHI'] });
    layout.layers[0].bindings.LBP = kp('y');
    layout.layers[0].bindings.RHI = { kind: 'none' };
    expect(trace(layout, 'y').keys).toEqual(['LBP']);
  });

  it('lists the direct key before a redundant combo', () => {
    const ways = enumerateProducers(compileLayout(withChord()), 'fold').bySymbol.get('y') ?? [];
    expect(ways.map((p) => p.id)).toEqual(['direct:base/RHI', 'combo:c']);
    // The Typing Paths card names the physical keys: one for the key, one for each key of the chord.
    expect(ways.map((p) => p.cost)).toEqual([1, 2]);
  });

  it('is never pressed when it is a command, and is no way to type', () => {
    const layout = withChord({ role: 'command' });
    expect(trace(layout, 'y').keys).toEqual(['RHI']);
    const ways = enumerateProducers(compileLayout(layout), 'fold').bySymbol.get('y') ?? [];
    expect(ways.map((p) => p.id)).toEqual(['direct:base/RHI']);
  });

  it('does not activate a layer for a combo when a direct key works', () => {
    expect(trace(withChord({ layers: ['mid'] }), 'y').keys).toEqual(['RHI']);
  });

  it('activates a layer for a combo when no direct key works', () => {
    const layout = withChord({ layers: ['mid'] });
    layout.layers[0].bindings.RHI = { kind: 'none' };
    const t = trace(layout, 'y');
    expect(t.keys).toEqual(['R0', 'combo:c']);
    expect(t.presses).toBe(2);
  });

  it('compares a two-key chord with the two physical presses through a layer', () => {
    const layout = withChord();
    layout.layers[0].bindings.RHI = { kind: 'none' };
    layout.layers[1].bindings.RHI = kp('y');
    expect(trace(layout, 'y').keys).toEqual(['R0', 'RHI']);
    // The home-row chord ties in physical presses and wins on effort (no extra event).
    const cheap = withChord({ keys: ['LHM', 'LHI'] });
    cheap.layers[0].bindings.RHI = { kind: 'none' };
    cheap.layers[1].bindings.LBP = kp('y');
    expect(trace(cheap, 'y').keys).toEqual(['combo:c']);
  });

  it('chooses a two-key chord rather than three physical presses through layers', () => {
    const layout = withChord();
    layout.layers[0].bindings.RHI = { kind: 'none' };
    layout.layers[1].bindings.LHM = { kind: 'sl', layer: 'lost' };
    layout.layers[2].bindings.RHI = kp('y');
    const t = trace(layout, 'y');
    expect(t.keys).toEqual(['combo:c']);
    expect(t.presses).toBe(1);
  });

  it('falls through to the other ways where nothing brings its layer on', () => {
    expect(trace(withChord({ layers: ['lost'] }), 'y').keys).toEqual(['RHI']);
  });

  it('is the way where the direct key is on a layer nothing brings on', () => {
    const layout = withChord();
    layout.layers[0].bindings.RHI = { kind: 'none' };
    layout.layers[2].bindings.RHI = kp('y');
    expect(trace(layout, 'y').keys).toEqual(['combo:c']);
  });

  it('does not pre-empt the Repeat key for a doubled letter', () => {
    const repeat = withChord();
    repeat.layers[0].bindings.R1 = { kind: 'key_repeat' };
    // A key and a redundant chord: the key, then Repeat, not the chord twice.
    expect(trace(repeat, 'yy').keys).toEqual(['RHI', 'R1']);
    // Only the chord: the chord, then Repeat, not the chord twice.
    repeat.layers[0].bindings.RHI = { kind: 'none' };
    expect(trace(repeat, 'yy').keys).toEqual(['combo:c', 'R1']);
  });

  it('leaves a declared doubled-letter policy to the direct key, not the redundant chord', () => {
    const layout = withChord();
    layout.layers[0].bindings.R1 = { kind: 'key_repeat' };
    const declared = { ...layout, typingRules: { doubledLetters: [{ way: 'tapTwice' as const }] } };
    expect(trace(declared, 'yy').keys).toEqual(['RHI', 'RHI']);
  });

  it('takes the direct key for a capital too, in the model case', () => {
    const layout = withChord();
    layout.layers[0].bindings.R1 = { kind: 'sk', mod: 'LSHIFT' };
    layout.keys.shift = { key: 'R1', kind: 'sk' };
    const t = trace(layout, 'Y', { caseMode: 'model' });
    expect(t).toMatchObject({ out: 'Y', keys: ['R1', 'RHI'] });
  });

  it('is beaten by a macro or an adaptive key too, each one physical key', () => {
    const macro = withChord();
    macro.layers[0].bindings.RHI = { kind: 'macro', symbols: 'y' };
    expect(trace(macro, 'y').keys).toEqual(['RHI']);
    const adaptive = withChord();
    adaptive.layers[0].bindings.LHM = kp('a');
    adaptive.layers[0].bindings.RHI = {
      kind: 'adaptive',
      default: kp('q'),
      triggers: [{ afterAny: ['a'], binding: kp('y') }],
    };
    expect(trace(adaptive, 'ay').keys).toEqual(['LHM', 'RHI']);
  });

  it('keeps the order set by hand for a symbol, the combo not first', () => {
    const layout = {
      ...withChord(),
      typingPaths: { y: [{ producer: 'direct:base/RHI' }, { producer: 'combo:c' }] },
    };
    expect(trace(layout, 'y').keys).toEqual(['RHI']);
  });

  it('honors an explicit direct-first order where the default is the combo', () => {
    // The home-row chord ties the key on a layer in physical presses and wins on effort.
    const layout = withChord({ keys: ['LHM', 'LHI'] });
    layout.layers[0].bindings.RHI = { kind: 'none' };
    layout.layers[1].bindings.LBP = kp('y');
    expect(trace(layout, 'y').keys).toEqual(['combo:c']);
    const ordered = {
      ...layout,
      typingPaths: { y: [{ producer: 'direct:mid/LBP' }, { producer: 'combo:c' }] },
    };
    expect(trace(ordered, 'y').keys).toEqual(['R0', 'LBP']);
  });

  it('honors an explicit combo-first order and a disabled direct path', () => {
    const layout = withChord();
    const ordered = { ...layout, typingPaths: { y: [{ producer: 'combo:c' }] } };
    expect(trace(ordered, 'y').keys).toEqual(['combo:c']);
    const disabled = {
      ...layout,
      typingPaths: { y: [{ producer: 'direct:base/RHI', enabled: false }] },
    };
    expect(trace(disabled, 'y').keys).toEqual(['combo:c']);
  });

  describe('a combo that brings a layer on', () => {
    /** `z` on a layer of its own, which a redundant chord taps as a one-shot; `1` on another. */
    const layered = (bindings: Record<string, Binding>): Layout => ({
      format: 'layerbench/layout@1',
      name: 'A chord to a layer',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        { id: 'base', bindings: { L0: kp(' '), ...bindings } },
        { id: 'mid', bindings: { '*': { kind: 'trans' }, RHI: kp('z') } },
        { id: 'num', bindings: { '*': { kind: 'trans' }, RHM: kp('1') } },
      ],
      combos: [{ id: 'c', keys: ['LBP', 'LBR'], binding: { kind: 'sl', layer: 'mid' } }],
    });

    it('keeps its one-shot ahead of a key that holds the layer: a hold is not the same', () => {
      const layout = layered({ L1: { kind: 'mo', layer: 'mid' } });
      expect(trace(layout, 'z').keys).toEqual(['combo:c', 'RHI']);
    });

    it('does not give way to a key on a layer that has to be brought on first', () => {
      // The one-shot key is on `num`, which only a `tog` key reaches.
      const layout = layered({ R0: { kind: 'tog', layer: 'num' }, RHI: kp('a') });
      layout.layers[2].bindings.LHI = { kind: 'sl', layer: 'mid' };
      layout.combos = [
        { id: 'c', keys: ['LBP', 'LBR', 'LBM'], binding: { kind: 'sl', layer: 'mid' } },
      ];
      expect(trace(layout, 'za')).toMatchObject({ out: 'za', keys: ['combo:c', 'RHI', 'RHI'] });
    });

    it('keeps the one-shot where holding another layer would hide the letter', () => {
      const layout = layered({ LHI: { kind: 'mo', layer: 'num' } });
      layout.layers[2].bindings = { '*': { kind: 'trans' }, LBP: { kind: 'sl', layer: 'mid' } };
      layout.layers[2].bindings.RHI = kp('2');
      layout.combos = [{ id: 'c', keys: ['LBM', 'LBI'], binding: { kind: 'sl', layer: 'num' } }];
      expect(trace(layout, 'z')).toMatchObject({ out: 'z', keys: ['combo:c', 'LBP', 'RHI'] });
    });

    it('keeps the one-shot where the key that holds the layer is typed with again', () => {
      const layout = layered({
        R1: { kind: 'hold_tap', tap: kp('a'), hold: { kind: 'mo', layer: 'mid' } },
      });
      layout.layers[1].bindings = { '*': { kind: 'trans' }, LBI: kp('v') };
      const t = trace(layout, 'va a');
      expect(t.out).toBe('va a');
      expect(t.keys).toEqual(['combo:c', 'LBI', 'R1', 'L0', 'R1']);
    });

    it('is not passed by a one-shot where it switches the other layers off', () => {
      const layout = layered({
        LBR: { kind: 'tog', layer: 'num' },
        LBI: { kind: 'sl', layer: 'mid' },
      });
      layout.layers[1].bindings = { '*': { kind: 'trans' }, LHR: kp('v') };
      layout.layers[2].bindings = { '*': { kind: 'trans' }, LHR: kp('2') };
      layout.combos = [{ id: 'c', keys: ['LBP', 'R1'], binding: { kind: 'to', layer: 'mid' } }];
      expect(trace(layout, '2v').out).toBe('2v');
    });

    it('does not pre-empt a base key seen through a held layer', () => {
      const layout = layered({
        L1: { kind: 'mo', layer: 'num' },
        R0: { kind: 'sl', layer: 'mid' },
      });
      expect(trace(layout, '1z').keys).toEqual(['L1', 'RHM', 'R0', 'RHI']);
    });

    it.each(['tog', 'to'] as const)(
      'is not pre-empted by a `%s` key, which would leave the layer on',
      (kind) => {
        const layout = layered({ RHI: kp('a'), R0: { kind, layer: 'mid' } });
        const t = trace(layout, 'za');
        expect(t.keys).toEqual(['combo:c', 'RHI', 'RHI']);
        expect(t.out).toBe('za');
      },
    );

    it('leaves the keys to the layer in their own order where it is not the one to yield', () => {
      // A tap dance's second tap and a `tog` key bring the layer on; a three-key chord too.
      const keys: Record<string, Binding> = {
        RHI: kp('a'),
        LHI: { kind: 'tap_dance', bindings: [kp('x'), { kind: 'sl', layer: 'mid' }] },
        LHM: { kind: 'tog', layer: 'mid' },
      };
      const without = layered(keys);
      without.combos = [];
      const withThree = layered(keys);
      withThree.combos = [
        { id: 'c', keys: ['LBP', 'LBR', 'LBM'], binding: { kind: 'sl', layer: 'mid' } },
      ];
      expect(trace(without, 'za').keys).toEqual(['LHI', 'LHI', 'RHI', 'RHI']);
      expect(trace(withThree, 'za').keys).toEqual(trace(without, 'za').keys);
    });

    it('does not take a declared activator its place', () => {
      const layout = layered({
        LHI: { kind: 'tap_dance', bindings: [kp('x'), { kind: 'sl', layer: 'mid' }] },
        LHM: { kind: 'sl', layer: 'mid' },
      });
      layout.activators = { mid: [{ via: 'key:base/LHI' }] };
      expect(trace(layout, 'z').keys).toEqual(['LHI', 'LHI', 'RHI']);
    });

    it('is kept where holding the layer on a thumb would take a thumb key of the layer', () => {
      const layout = layered({ R0: { kind: 'mo', layer: 'mid' } });
      layout.layers[1].bindings.R1 = kp('v');
      expect(trace(layout, 'v').keys).toEqual(['combo:c', 'R1']);
    });

    it('is the way where the key to the layer is out of reach of a held thumb', () => {
      // The key is the one that holds the other layer, held still.
      const same = layered({
        L1: {
          kind: 'hold_tap',
          tap: { kind: 'sl', layer: 'mid' },
          hold: { kind: 'mo', layer: 'num' },
        },
      });
      expect(trace(same, '1z').keys).toEqual(['L1', 'RHM', 'combo:c', 'RHI']);
      // The key is the other thumb of the hand whose thumb holds.
      const pair = layered({
        R0: { kind: 'mo', layer: 'num' },
        R1: { kind: 'sl', layer: 'mid' },
      });
      expect(trace(pair, '1z').keys).toEqual(['R0', 'RHM', 'combo:c', 'RHI']);
    });

    it.each([
      ['tog', ['LBP', 'LBR']],
      ['to', ['LBP', 'LBR']],
      ['tog', ['LBP', 'LBR', 'LBM']],
    ] as const)(
      'types its digit over a `%s` key that would leave the layer on (%j)',
      (kind, keys) => {
        const layout = layered({ RHI: kp('a'), R0: { kind, layer: 'num' } });
        layout.layers[2].bindings = { '*': { kind: 'trans' }, RHI: kp('1') };
        layout.combos = [{ id: 'one', keys: [...keys], binding: kp('1') }];
        const t = trace(layout, '1a');
        expect(t.out).toBe('1a');
        expect(t.keys).toEqual(['combo:one', 'RHI']);
      },
    );

    describe('where single keys would leave the board worse than the chord does', () => {
      const board = (layers: Record<string, Binding>[], combos: Layout['combos']): Layout => ({
        format: 'layerbench/layout@1',
        name: 'A board',
        hostLocale: 'symbols',
        geometry: { preset: '3x5+2' },
        keys: { space: 'L0' },
        layers: layers.map((bindings, i) => ({
          id: ['base', 'mid', 'num'][i],
          bindings:
            i === 0 ? { L0: kp(' '), ...bindings } : { '*': { kind: 'trans' }, ...bindings },
        })) as Layout['layers'],
        combos,
      });

      it('keeps the combo where a key would switch to another layer than the combo does', () => {
        // `z` is on `mid`, which a key toggles on, and on a combo of `num`, which a key switches to.
        const layout = board(
          [
            { LBR: { kind: 'tog', layer: 'mid' }, R1: { kind: 'to', layer: 'num' } },
            { R1: kp('v'), LBM: kp('z') },
            { RHR: kp('a') },
          ],
          [{ id: 'c', keys: ['LHR', 'R0'], binding: kp('z'), layers: ['num'] }],
        );
        expect(trace(layout, 'za')).toMatchObject({ out: 'za', keys: ['R1', 'combo:c', 'RHR'] });
      });

      it('keeps a combo that switches to a layer over a key that switches to another', () => {
        const layout = board(
          [
            { LHI: kp('v'), R0: { kind: 'to', layer: 'mid' }, LBP: { kind: 'to', layer: 'num' } },
            { LHI: kp('a'), LHR: kp('2') },
            {},
          ],
          [{ id: 'c', keys: ['LBM', 'LBR', 'R0'], binding: kp('2'), layers: ['num'] }],
        );
        expect(trace(layout, '2v')).toMatchObject({ out: '2v', keys: ['LBP', 'combo:c', 'LHI'] });
      });

      it('keeps the way main takes where the key that would do is out of reach of a held thumb', () => {
        const layout = board(
          [
            { LHI: kp('v'), R0: kp('z'), R1: { kind: 'mo', layer: 'num' } },
            { LHI: kp('z') },
            { RHI: kp('1') },
          ],
          [{ id: 'c', keys: ['LBM', 'LHR'], binding: { kind: 'tog', layer: 'mid' } }],
        );
        expect(trace(layout, '1zv').out).toBe('1zv');
      });

      it('does not let a key beside a held thumb stand in for the key that brings a layer on', () => {
        const layout = board(
          [
            {
              R0: { kind: 'sl', layer: 'num' },
              LBM: { kind: 'sl', layer: 'num' },
              R1: { kind: 'lt', layer: 'mid', tap: kp('z') },
            },
            { LHI: kp('1') },
            { LTM: kp('a') },
          ],
          [{ id: 'c', keys: ['LBI', 'L1'], binding: kp('a') }],
        );
        const t = trace(layout, '1a');
        expect(t.out).toBe('1a');
        expect(t.keys).not.toContain('R0');
      });

      it('keeps a held layer held for a combo it never presses, as it would be without it', () => {
        const layout = board(
          [{ R1: { kind: 'lt', layer: 'num', tap: kp('z') } }, { LBM: kp('v') }],
          [{ id: 'c', keys: ['R1', 'LTM', 'R0'], binding: kp('v') }],
        );
        layout.layers[1].id = 'num';
        const t = trace(layout, 'vv');
        expect(t.out).toBe('vv');
        expect(t.keys).toEqual(['combo:c', 'combo:c']);
      });

      it('takes a key over a combo only where the layer is already held', () => {
        const layout = board(
          [{ R0: { kind: 'mo', layer: 'num' } }, { RHI: kp('1'), RHM: kp('2') }],
          [{ id: 'c', keys: ['LBI', 'LBM', 'LBR'], binding: kp('1') }],
        );
        layout.layers[1].id = 'num';
        const t = trace(layout, '1212');
        expect(t.out).toBe('1212');
        expect(t.keys).toEqual(['combo:c', 'R0', 'RHM', 'RHI', 'RHM']);
      });
    });

    it('types its letter where the key for it is out of reach of a held thumb', () => {
      const layout = layered({ R0: { kind: 'mo', layer: 'num' }, R1: kp('e') });
      layout.combos = [{ id: 'e', keys: ['LBP', 'LBR'], binding: kp('e') }];
      expect(trace(layout, 'e').keys).toEqual(['R1']);
      expect(trace(layout, '1e').keys).toEqual(['R0', 'RHM', 'combo:e']);
    });

    it('is the way where no key brings the layer on', () => {
      expect(trace(layered({}), 'z').keys).toEqual(['combo:c', 'RHI']);
    });
  });

  describe('a dead key on a combo', () => {
    /** An acute accent on a combo, a key for `é`, and keys for `y` and `e`, which `ý` composes with. */
    const withDeadKey = (role?: 'command'): Layout => ({
      format: 'layerbench/layout@1',
      name: 'A dead key',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: { L0: kp(' '), RHI: kp('é'), RHM: kp('e'), RHR: kp('y') },
        },
      ],
      combos: [
        {
          id: 'dk',
          keys: ['LBP', 'LBR'],
          binding: { kind: 'dead_key', diacritic: '´' },
          layers: ['base'],
          timeoutMs: 30,
          slowRelease: false,
          ...(role ? { role } : {}),
        },
      ],
    });

    it('types the letters no key types, and leaves the others to the key that does', () => {
      expect(trace(withDeadKey(), 'ý').keys).toEqual(['combo:dk', 'RHR']);
      expect(trace(withDeadKey(), 'é').keys).toEqual(['RHI']);
    });

    it('is not among the first tier: its letters are ways like any other, the cheapest first', () => {
      const ways = enumerateProducers(compileLayout(withDeadKey()), 'fold').bySymbol.get('é') ?? [];
      expect(ways.map((p) => p.kind)).toEqual(['direct', 'deadkey']);
    });

    it('types nothing when it is a command', () => {
      expect(trace(withDeadKey('command'), 'ý').out.trim()).toBe('');
    });

    it('accents the letter of the direct key, not of a redundant chord', () => {
      const layout = withDeadKey();
      layout.combos?.push({ id: 'y', keys: ['LHM', 'LHI'], binding: kp('y') });
      expect(trace(layout, 'ý').keys).toEqual(['combo:dk', 'RHR']);
    });

    it('comes after a chord for the whole letter, however many keys the chord has', () => {
      const layout = withDeadKey();
      layout.combos?.push({ id: 'whole', keys: ['LBM', 'LBI', 'LHM', 'LHI'], binding: kp('ý') });
      expect(trace(layout, 'ý').keys).toEqual(['combo:whole']);
    });
  });

  describe('a dead key beside a macro for its letter', () => {
    /**
     * A circumflex dead key and `e` side by side on the base layer, and a macro for `ê` on a
     * one-shot layer: two presses either way, the dead key's on the cheaper keys.
     */
    const board = (withMacro: boolean): Layout => ({
      format: 'layerbench/layout@1',
      name: 'Dead key and macro',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            L0: kp(' '),
            LHI: { kind: 'dead_key', diacritic: '^' },
            RHI: kp('e'),
            R0: { kind: 'sl', layer: 'acc' },
          },
        },
        {
          id: 'acc',
          bindings: {
            '*': { kind: 'trans' },
            ...(withMacro ? { LBP: { kind: 'macro', symbols: 'ê' } } : {}),
          },
        },
      ],
    });

    it('types the letter with the macro, never the dead key first', () => {
      const t = trace(board(true), 'ê');
      expect(t.out).toBe('ê');
      expect(t.keys).toEqual(['R0', 'LBP']);
    });

    it('types it with the dead key where nothing types it whole', () => {
      expect(trace(board(false), 'ê').keys).toEqual(['LHI', 'RHI']);
    });

    it("names the letter's press by its key's own letter, the accent being the dead key's", () => {
      const t = trace(board(false), 'ê');
      expect(t.out).toBe('ê');
      expect(t.steps.map((s) => s.label)).toEqual(['^', 'e']);
    });

    it('names a key or combo whose own macro presses the dead key by what it types', () => {
      const accent = { kind: 'dead_key' as const, diacritic: '´' };
      const layout: Layout = {
        format: 'layerbench/layout@1',
        name: 'Own dead key',
        hostLocale: 'symbols',
        geometry: { preset: '3x5+2' },
        keys: { space: 'L0' },
        layers: [
          {
            id: 'base',
            bindings: {
              L0: kp(' '),
              RHI: { kind: 'macro', steps: [accent, kp('a')] },
            },
          },
        ],
        combos: [
          {
            id: 'oacute',
            keys: ['LHI', 'LHM'],
            binding: { kind: 'macro', steps: [accent, kp('o')] },
            layers: ['base'],
            timeoutMs: 30,
            slowRelease: false,
          },
        ],
      };
      const t = trace(layout, 'áó');
      expect(t.out).toBe('áó');
      expect(t.steps.map((s) => s.label)).toEqual(['á', 'ó']);
    });

    it('types its capital with the macro too', () => {
      const layout = board(true);
      const shifted: Layout = {
        ...layout,
        keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } },
        layers: [
          {
            ...layout.layers[0],
            bindings: { ...layout.layers[0].bindings, R1: { kind: 'sk', mod: 'LSHIFT' } },
          },
          layout.layers[1],
        ],
      };
      const t = trace(shifted, 'Ê', { caseMode: 'model' });
      expect(t.out).toBe('Ê');
      expect(t.keys).not.toContain('LHI');
    });

    it('lists the dead key last among the ways, for Typing paths', () => {
      const ways = enumerateProducers(compileLayout(board(true)), 'fold').bySymbol.get('ê') ?? [];
      expect(ways.map((p) => p.kind)).toEqual(['macro', 'deadkey']);
    });

    it('keeps an order set by hand that puts the dead key first', () => {
      const layout: Layout = {
        ...board(true),
        typingPaths: {
          ê: [{ producer: 'deadkey:base/LHI+direct:base/RHI' }, { producer: 'macro:acc/LBP' }],
        },
      };
      expect(trace(layout, 'ê').keys).toEqual(['LHI', 'RHI']);
    });

    it('types the letter with the macro over a dead key on a combo', () => {
      const layout = board(true);
      const onCombo: Layout = {
        ...layout,
        layers: [
          {
            ...layout.layers[0],
            bindings: { L0: kp(' '), RHI: kp('e'), R0: { kind: 'sl', layer: 'acc' } },
          },
          layout.layers[1],
        ],
        combos: [
          {
            id: 'dk',
            keys: ['LHI', 'LHM'],
            binding: { kind: 'dead_key', diacritic: '^' },
            layers: ['base'],
            timeoutMs: 30,
            slowRelease: false,
          },
        ],
      };
      expect(trace(onCombo, 'ê').keys).toEqual(['R0', 'LBP']);
    });
  });
});

describe('combos that do more than type a character', () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  const combo = (id: string, keys: string[], binding: Layout['layers'][0]['bindings'][string]) => ({
    id,
    keys,
    binding,
    layers: ['base'],
  });
  const board: Layout = {
    format: 'layerbench/layout@1',
    name: 'Combos',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      { id: 'base', bindings: { L0: kp(' '), LHI: kp('e') } },
      { id: 'up', bindings: { '*': { kind: 'trans' }, RHP: kp('§') } },
    ],
    combos: [
      combo('acute', ['RHI', 'RHM'], { kind: 'dead_key', diacritic: '´' }),
      combo('question', ['RTI', 'RTM'], { kind: 'hold_tap', tap: kp('?'), hold: kp('¿') }),
      combo('up', ['RBI', 'RBM'], { kind: 'sl', layer: 'up' }),
      combo('dance', ['LTI', 'LTM'], { kind: 'tap_dance', bindings: [kp('1'), kp('2')] }),
      combo('adaptive', ['LBI', 'LBM'], {
        kind: 'adaptive',
        default: kp('x'),
        triggers: [{ afterAny: ['e'], binding: kp('y') }],
      }),
    ],
  };

  it('accents the next letter with a dead key on a combo', () => {
    const t = trace(board, 'é');
    expect(t.out).toBe('é');
    expect(t.keys).toEqual(['combo:acute', 'LHI']);
  });

  it('types what a combo holds when its keys are held together, and its tap when tapped', () => {
    const t = trace(board, '? ¿');
    expect(t.out).toBe('? ¿');
    expect(t.keys).toEqual(['combo:question', 'L0', 'combo:question']);
  });

  it('holds a combo whose hold turns a layer on, to type what is there', () => {
    const held: Layout = {
      ...board,
      combos: (board.combos ?? []).map((c) =>
        c.id === 'up'
          ? { ...c, binding: { kind: 'hold_tap', tap: kp('!'), hold: { kind: 'sl', layer: 'up' } } }
          : c,
      ),
    };
    const t = trace(held, '§');
    expect(t.out).toBe('§');
    expect(t.keys).toEqual(['combo:up', 'RHP']);
  });

  it("reaches a layer by a tap dance's second tap, on a key and on a combo", () => {
    const dance: Binding = { kind: 'tap_dance', bindings: [kp('!'), { kind: 'sl', layer: 'up' }] };
    const onKey: Layout = {
      ...board,
      layers: [
        { ...board.layers[0], bindings: { ...board.layers[0].bindings, LHP: dance } },
        ...board.layers.slice(1),
      ],
      combos: (board.combos ?? []).filter((c) => c.id !== 'up'),
    };
    const key = trace(onKey, '§');
    expect(key.out).toBe('§');
    expect(key.keys).toEqual(['LHP', 'LHP', 'RHP']);
    const onCombo: Layout = {
      ...board,
      combos: (board.combos ?? []).map((c) => (c.id === 'up' ? { ...c, binding: dance } : c)),
    };
    const chord = trace(onCombo, '§');
    expect(chord.out).toBe('§');
    expect(chord.keys).toEqual(['combo:up', 'combo:up', 'RHP']);
  });

  it("presses a declared way in by a tap dance's second tap, before a key found on its own", () => {
    const dance: Binding = { kind: 'tap_dance', bindings: [kp('!'), { kind: 'sl', layer: 'up' }] };
    const layout: Layout = {
      ...board,
      layers: [
        {
          ...board.layers[0],
          bindings: { ...board.layers[0].bindings, LHP: dance, LHR: { kind: 'sl', layer: 'up' } },
        },
        ...board.layers.slice(1),
      ],
      combos: (board.combos ?? []).filter((c) => c.id !== 'up'),
      activators: { up: [{ via: 'key:base/LHP' }] },
    };
    const t = trace(layout, '§');
    expect(t.out).toBe('§');
    expect(t.keys).toEqual(['LHP', 'LHP', 'RHP']);
  });

  it('reaches a layer by a tap dance inside a tap dance, and by one held', () => {
    const withLHP = (binding: Binding): Layout => ({
      ...board,
      layers: [
        { ...board.layers[0], bindings: { ...board.layers[0].bindings, LHP: binding } },
        ...board.layers.slice(1),
      ],
      combos: (board.combos ?? []).filter((c) => c.id !== 'up'),
    });
    const inner: Binding = {
      kind: 'tap_dance',
      bindings: [{ kind: 'tap_dance', bindings: [{ kind: 'sl', layer: 'up' }, kp('!')] }, kp('@')],
    };
    expect(trace(withLHP(inner), '§').keys).toEqual(['LHP', 'RHP']);
    // Past its last branch the outer dance stays there, and the dance in it goes on choosing.
    const longer: Binding = {
      kind: 'tap_dance',
      bindings: [
        kp('!'),
        { kind: 'tap_dance', bindings: [kp('?'), kp('@'), { kind: 'sl', layer: 'up' }] },
      ],
    };
    expect(trace(withLHP(longer), '§').keys).toEqual(['LHP', 'LHP', 'LHP', 'RHP']);
    // However many branches it has.
    const nine: Binding = {
      kind: 'tap_dance',
      bindings: [...Array.from('12345678', (d) => kp(d)), { kind: 'sl', layer: 'up' }],
    };
    expect(trace(withLHP(nine), '§').keys).toEqual([...Array(9).fill('LHP'), 'RHP']);
    const held: Binding = { kind: 'tap_dance', bindings: [{ kind: 'mo', layer: 'up' }, kp('!')] };
    const t = trace(withLHP(held), '§');
    expect(t.out).toBe('§');
    expect(t.keys).toEqual(['LHP', 'RHP']);
  });

  it("reaches a layer by a tap dance's first tap", () => {
    const first: Layout = {
      ...board,
      layers: [
        {
          ...board.layers[0],
          bindings: {
            ...board.layers[0].bindings,
            LHP: { kind: 'tap_dance', bindings: [{ kind: 'sl', layer: 'up' }, kp('!')] },
          },
        },
        ...board.layers.slice(1),
      ],
      combos: (board.combos ?? []).filter((c) => c.id !== 'up'),
    };
    const t = trace(first, '§');
    expect(t.out).toBe('§');
    expect(t.keys).toEqual(['LHP', 'RHP']);
  });

  it('presses a combo that brings a layer on to type what is there', () => {
    const t = trace(board, '§');
    expect(t.out).toBe('§');
    expect(t.keys).toEqual(['combo:up', 'RHP']);
  });

  it("types a tap dance's second branch on a combo by tapping it twice", () => {
    const t = trace(board, '1 2');
    expect(t.out).toBe('1 2');
    expect(t.keys).toEqual(['combo:dance', 'L0', 'combo:dance', 'combo:dance']);
  });

  it('holds shift for a combo whose symbol is shifted, or a capital, as it would for a key, in model case', () => {
    const shifted: Layout = {
      ...board,
      keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } },
      layers: [
        {
          ...board.layers[0],
          bindings: { ...board.layers[0].bindings, R1: { kind: 'sk', mod: 'LSHIFT' } },
        },
        ...board.layers.slice(1),
      ],
      combos: [
        ...(board.combos ?? []),
        combo('hash', ['LTR', 'LTP'], { kind: 'kp', symbol: '3', shifted: '#' }),
        combo('w', ['LBR', 'LBP'], kp('w')),
      ],
    };
    // A capital of a letter only a combo has: shift, then the combo, as on a key.
    const capital = trace(shifted, 'W', { caseMode: 'model' });
    expect(capital.out).toBe('W');
    expect(capital.keys).toEqual(['R1', 'combo:w']);
    const t = trace(shifted, '3#', { caseMode: 'model' });
    expect(t.out).toBe('3#');
    expect(t.keys).toEqual(['combo:hash', 'R1', 'combo:hash']);
    // Folding case does not disable the modifier needed to produce a distinct symbol.
    expect(trace(shifted, '#')).toMatchObject({ out: '#', keys: ['R1', 'combo:hash'] });
  });

  it('taps a combo that gives a sticky Shift when no key gives one, for a capital', () => {
    const shiftCombo: Layout = {
      ...board,
      layers: [
        { ...board.layers[0], bindings: { ...board.layers[0].bindings, LHM: kp('w') } },
        ...board.layers.slice(1),
      ],
      combos: [
        ...(board.combos ?? []),
        combo('shift', ['LBR', 'LBP'], { kind: 'sk', mod: 'LSHIFT' }),
      ],
    };
    const t = trace(shiftCombo, 'W', { caseMode: 'model' });
    expect(t.out).toBe('W');
    expect(t.keys).toEqual(['combo:shift', 'LHM']);
  });

  it('falls back to a combo for Shift when the shift key is no shift where it is pressed', () => {
    const layout: Layout = {
      ...board,
      keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } },
      layers: [
        {
          ...board.layers[0],
          bindings: { ...board.layers[0].bindings, LHM: kp('w'), R1: kp('z') },
        },
        ...board.layers.slice(1),
      ],
      combos: [
        ...(board.combos ?? []),
        combo('shift', ['LBR', 'LBP'], { kind: 'sk', mod: 'LSHIFT' }),
      ],
    };
    const t = trace(layout, 'W', { caseMode: 'model' });
    expect(t.out).toBe('W');
    expect(t.keys).toEqual(['combo:shift', 'LHM']);
  });

  it('counts an adaptive key on a combo among the adaptive presses, still as a chord', () => {
    const st = simulate(compileLayout(board), 'x ey', opts).tables.stats;
    expect(st.adaptive_presses).toBe(2);
    expect(st.adaptive_trigger_hits).toBe(2);
    expect(st.chords).toBe(2);
  });

  it('types an adaptive key on a combo as it would on a key', () => {
    const t = trace(board, 'x ey');
    expect(t.out).toBe('x ey');
    expect(t.keys).toEqual(['combo:adaptive', 'L0', 'LHI', 'combo:adaptive']);
  });
});

describe('the kind of key a press is, in the statistics', () => {
  it('counts an adaptive key on the tap of a tap-hold among the adaptive presses', () => {
    const adaptive = {
      kind: 'adaptive' as const,
      default: { kind: 'kp' as const, symbol: 'h' },
      triggers: [{ afterAny: ['a'], binding: { kind: 'kp' as const, symbol: 'v' } }],
    };
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'Held adaptive',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            L0: { kind: 'kp', symbol: ' ' },
            LHM: { kind: 'kp', symbol: 'a' },
            LHR: { kind: 'hold_tap', tap: adaptive, hold: { kind: 'mod', mod: 'LGUI' } },
          },
        },
      ],
    };
    // h from the default, then v from the branch after a.
    const compiled = compileLayout(layout);
    const sim = simulate(compiled, normalizeText('ha av', { caseMode: 'fold' }), opts);
    expect(sim.tables.stats.adaptive_presses).toBe(2);
    expect(sim.tables.stats.adaptive_trigger_hits).toBe(2);
    // One press per legend it typed, both of them the adaptive key they are.
    const lhr = compiled.keyIndex.get('LHR');
    const atKey = sim.tables.presses.presses.filter((k) => k.pos === lhr);
    expect(atKey.map((k) => [k.label, k.kind])).toEqual([
      ['h', 'adaptive'],
      ['v', 'adaptive'],
    ]);
  });
});

describe('a capital with home row mods and no Shift key of its own', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const layout = withMods({
    format: 'layerbench/layout@1',
    name: 'Home row mods',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          LHP: kp('a'),
          LHR: kp('s'),
          LHM: kp('d'),
          LHI: kp('t'),
          RHI: kp('n'),
          RHM: kp('e'),
          RHR: kp('i'),
          RHP: kp('o'),
        },
      },
    ],
    combos: [{ id: 'z', keys: ['LHR', 'LHI'], binding: kp('z') }],
  });
  const model = { caseMode: 'model' as const };

  it("holds the other hand's Shift, never the one on its own key", () => {
    expect(trace(layout, 'T', model)).toMatchObject({ out: 'T', keys: ['RHI', 'LHI'] });
    expect(trace(layout, 'S', model)).toMatchObject({ out: 'S', keys: ['RHI', 'LHR'] });
    expect(trace(layout, 'N', model)).toMatchObject({ out: 'N', keys: ['LHI', 'RHI'] });
  });

  it('holds no Shift on the key that typed the accent of an accented capital', () => {
    const accented = withMods({
      ...layout,
      layers: [
        {
          ...layout.layers[0],
          bindings: {
            ...layout.layers[0].bindings,
            LHM: kp('e'),
            RHM: kp('d'),
            RHI: { kind: 'dead_key', diacritic: '´' },
          },
        },
      ],
    });
    // The accent on the right index, the letter on the left middle: Shift is the left index's, as
    // the right one types the accent.
    expect(trace(accented, 'É', model)).toMatchObject({ out: 'É', keys: ['RHI', 'LHI', 'LHM'] });
  });

  it('cannot type an accented capital when the only Shifts are on the keys it presses', () => {
    // The accent on the right index, the letter on the left one: no Shift is left to hold.
    const accented = withMods({
      ...layout,
      layers: [
        {
          ...layout.layers[0],
          bindings: {
            ...layout.layers[0].bindings,
            LHI: kp('e'),
            RHI: { kind: 'dead_key', diacritic: '´' },
            RHM: kp('h'),
          },
        },
      ],
    });
    expect(trace(accented, 'é').out).toBe('é');
    const t = trace(accented, 'É', model);
    expect(t.out).toBe('');
    expect(t.coverage.unproducible.get('É')).toBe(1);
  });

  it("holds no Shift on a chord's own keys", () => {
    const t = trace(layout, 'Z', model);
    expect(t.out).toBe('Z');
    expect(t.keys[0]).toBe('RHI');
  });

  it('holds a Shift thumb first, but none on the hand whose thumb types the letter', () => {
    const thumbs = withMods({
      ...layout,
      keys: { space: 'R0' },
      layers: [
        {
          ...layout.layers[0],
          bindings: {
            ...layout.layers[0].bindings,
            L0: kp('r'),
            L1: {
              kind: 'hold_tap',
              tap: { kind: 'key_repeat' },
              hold: { kind: 'mod', mod: 'LSHIFT' },
            },
            R0: kp(' '),
          },
        },
      ],
    });
    const held = (t: ReturnType<typeof trace>) =>
      t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key);
    const t = trace(thumbs, 'T', model);
    expect(t).toMatchObject({ out: 'T', keys: ['L1', 'LHI'] });
    expect(held(t)).toEqual(['L1']);
    // The left thumb types the letter, so it holds nothing.
    const r = trace(thumbs, 'R', model);
    expect(r).toMatchObject({ out: 'R', keys: ['RHI', 'L0'] });
    expect(held(r)).toEqual(['RHI']);
  });

  it("holds no Shift on a chord's own keys when they are on both hands", () => {
    const across: Layout = {
      ...layout,
      combos: [{ id: 'z', keys: ['LHI', 'RHM'], binding: kp('z') }],
    };
    const t = trace(across, 'Z', model);
    expect(t.out).toBe('Z');
    expect(t.keys).toEqual(['RHI', 'combo:z']);
    expect(t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key)).toEqual(['RHI']);
  });

  it.each(
    BUNDLED_LAYOUTS.filter((l) => !l.keys.shift && givesShift(l)).map((l) => [l.id, l] as const),
  )(
    'types on %s the capital of every letter it types alone, with a home row Shift',
    (_id, layout) => {
      const compiled = compileLayout(layout);
      const typed = (text: string, extra = {}) =>
        explain(compiled, text, { ...opts, ...extra })
          .steps.map((s) => s.symbols)
          .join('');
      for (const c of 'abcdefghijklmnopqrstuvwxyz') {
        if (typed(c) !== c) continue;
        const capital = c.toUpperCase();
        const { steps } = explain(compiled, capital, { ...opts, ...model });
        const held = steps.filter((s) => s.kind === 'hold_press').map((s) => s.key);
        // A chord's keys, each of them.
        const keys = (id: string) => {
          const at = compiled.positions.find((p) => p.id === id);
          return at ? at.members.map((i) => compiled.positions[i].id) : [id];
        };
        const pressed = steps
          .filter((s) => s.kind !== 'hold_press' && s.kind !== 'hold_release')
          .flatMap((s) => keys(s.key));
        // One of its home row Shifts, and never on a key the capital itself presses: the index
        // fingers' on most layouts, its author's where it holds its author's.
        const shifts = (k: string) => {
          const b = layout.layers[0].bindings[k];
          return b?.kind === 'hold_tap' && b.hold.kind === 'mod' && b.hold.mod === 'LSHIFT';
        };
        expect([capital, steps.map((s) => s.symbols).join('')]).toEqual([capital, capital]);
        expect([capital, held.filter(shifts).length]).toEqual([capital, 1]);
        expect([capital, held.filter((k) => pressed.includes(k))]).toEqual([capital, []]);
      }
    },
  );
});

describe('how a layout that declares its rules is typed', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const model = { caseMode: 'model' as const };
  const held = (t: ReturnType<typeof trace>) =>
    t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key);
  /** A board with two ways to shift: R1 taps a sticky Shift, and L1 holds one. */
  const twoShifts = (
    extra: Partial<Layout> = {},
    l1: Binding = { kind: 'mod', mod: 'LSHIFT' },
  ): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Two Shifts',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          L1: l1,
          R1: { kind: 'sk', mod: 'LSHIFT' },
          LHM: kp('a'),
          RHM: kp('e'),
        },
      },
    ],
    ...extra,
  });

  it('presses its shift key as its kind says, and any other key after it, when it declares no rule', () => {
    const t = trace(twoShifts(), 'A', model);
    expect(t).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
    expect(held(t)).toEqual([]);
    // A kind of hold, with a key that only taps: the hold on another key is used.
    const hold = twoShifts({ keys: { space: 'L0', shift: { key: 'R1', kind: 'hold' } } });
    const t2 = trace(hold, 'A', model);
    expect(t2.keys).toEqual(['L1', 'LHM']);
    expect(held(t2)).toEqual(['L1']);
  });

  it('tries the ways it declares in their order, on the shift key and on every other key', () => {
    const holdFirst = twoShifts({ typingRules: { shift: [{ way: 'hold' }, { way: 'sk' }] } });
    const t = trace(holdFirst, 'A', model);
    // The shift key only taps, so the hold goes to the key that holds, before the tap is tried.
    expect(t).toMatchObject({ out: 'A', keys: ['L1', 'LHM'] });
    expect(held(t)).toEqual(['L1']);
    const stickyFirst = twoShifts({ typingRules: { shift: [{ way: 'sk' }, { way: 'hold' }] } });
    expect(trace(stickyFirst, 'A', model)).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
  });

  it('falls to the next way when the first is on no key, and uses none that is off', () => {
    const noHold = twoShifts(
      { typingRules: { shift: [{ way: 'hold' }, { way: 'sk' }] } },
      { kind: 'kp', symbol: 'x' },
    );
    expect(trace(noHold, 'A', model)).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
    const holdOff = twoShifts({
      typingRules: { shift: [{ way: 'hold', enabled: false }, { way: 'sk' }] },
    });
    expect(trace(holdOff, 'A', model)).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
    const stickyOff = twoShifts({
      typingRules: { shift: [{ way: 'sk', enabled: false }, { way: 'hold' }] },
    });
    const t = trace(stickyOff, 'A', model);
    expect(t).toMatchObject({ out: 'A', keys: ['L1', 'LHM'] });
    expect(held(t)).toEqual(['L1']);
    // With every way off, which the editor and a document refuse, a capital has no way to be typed.
    const none = twoShifts(
      {
        typingRules: {
          shift: [
            { way: 'hold', enabled: false },
            { way: 'sk', enabled: false },
          ],
        },
      },
      { kind: 'kp', symbol: 'x' },
    );
    expect(trace(none, 'A', model).out).not.toBe('A');
  });

  it('follows its declared shift rule with no shift key of its own, on the keys that give Shift', () => {
    const noKey = twoShifts({ typingRules: { shift: [{ way: 'sk' }, { way: 'hold' }] } });
    delete noKey.keys.shift;
    expect(trace(noKey, 'A', model)).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
    const holdOnly = { ...noKey, typingRules: { shift: [{ way: 'hold' as const }] } };
    expect(trace(holdOnly, 'A', model)).toMatchObject({ out: 'A', keys: ['L1', 'LHM'] });
  });

  const withRules = (
    doubledLetters: NonNullable<Layout['typingRules']>['doubledLetters'],
  ): Layout => ({
    ...magicRomak,
    typingRules: { doubledLetters },
  });
  const REPEAT_KEYS = ['RBI', 'RHR', 'RTI', 'L1', 'RTM'];
  const TAP_KEYS = ['RBI', 'RHR', 'RTI', 'RTI', 'RTM'];

  it('types a doubled letter the first way it declares that works, and none that is off', () => {
    expect(trace(withRules([{ way: 'repeatKey' }, { way: 'tapTwice' }]), 'hello').keys).toEqual(
      REPEAT_KEYS,
    );
    expect(trace(withRules([{ way: 'tapTwice' }, { way: 'repeatKey' }]), 'hello').keys).toEqual(
      TAP_KEYS,
    );
    expect(
      trace(withRules([{ way: 'repeatKey', enabled: false }, { way: 'tapTwice' }]), 'hello').keys,
    ).toEqual(TAP_KEYS);
    expect(
      trace(withRules([{ way: 'tapTwice', enabled: false }, { way: 'repeatKey' }]), 'hello').keys,
    ).toEqual(REPEAT_KEYS);
  });

  it('taps twice when the repeat key is first and the layout has none', () => {
    const noRepeat = withoutFeatures(magicRomak, ['repeat']);
    const declared = {
      ...noRepeat,
      typingRules: { doubledLetters: [{ way: 'repeatKey' as const }] },
    };
    // Tapping twice is the way it did not name, on after the one it did.
    expect(trace(declared, 'hello').keys).toEqual(TAP_KEYS);
  });

  it('keeps the options as they are: a policy given there is the one used', () => {
    const declared = withRules([{ way: 'repeatKey' }, { way: 'tapTwice' }]);
    expect(trace(declared, 'hello', { repeatPolicy: 'tap_twice' }).keys).toEqual(TAP_KEYS);
  });

  it('leaves a symbol with an order of its own as it is, for its doubled letter', () => {
    const declared = withRules([{ way: 'repeatKey' }, { way: 'tapTwice' }]);
    const ordered = trace(declared, 'hello', {
      // `l` set by hand: the key tapped, never the repeat key.
      typingPaths: { l: [{ producer: 'direct:alpha1/RTI' }] },
    });
    expect(ordered.out).toBe('hello');
    expect(ordered.keys).toEqual(TAP_KEYS);
  });

  it('types by the engine’s own ways when the layout declares no rule, at both policies', () => {
    expect(trace(magicRomak, 'hello').keys).toEqual(REPEAT_KEYS);
    expect(trace(magicRomak, 'hello', { repeatPolicy: 'tap_twice' }).keys).toEqual(TAP_KEYS);
  });
});

describe('the Shift a capital takes: the cheapest press that gives it, part of the word', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const SK: Binding = { kind: 'sk', mod: 'LSHIFT' };
  const model = { caseMode: 'model' as const };
  const held = (t: ReturnType<typeof trace>) =>
    t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key);
  /**
   * A one-shot Shift on each inner thumb, L1 the shift key; the outer left thumb types `r`, the
   * outer right one a space, and the home row `a` `n` `e`.
   */
  const twoThumbs = (extra: Record<string, Binding> = {}, shift = 'L1'): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Two one-shot Shifts',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'R0', shift: { key: shift, kind: 'sk' } },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp('r'),
          L1: SK,
          R0: kp(' '),
          R1: SK,
          LHM: kp('a'),
          RHI: kp('n'),
          RHM: kp('e'),
          ...extra,
        },
      },
    ],
  });

  it('takes the other thumb when the shift key would make a same-finger pair with the letter', () => {
    // L1 then L0 is the left thumb twice: R1's one-shot Shift is the cheaper.
    expect(trace(twoThumbs(), 'R', model)).toMatchObject({ out: 'R', keys: ['R1', 'L0'] });
    // The same with the shift key on the right and the letter on the right thumb.
    const right = twoThumbs({ L0: kp(' '), R0: kp('r') }, 'R1');
    right.keys.space = 'L0';
    expect(trace(right, 'R', model)).toMatchObject({ out: 'R', keys: ['L1', 'R0'] });
  });

  it('keeps the shift key where the two cost the same, whichever side it is on', () => {
    expect(trace(twoThumbs(), 'A', model).keys).toEqual(['L1', 'LHM']);
    expect(trace(twoThumbs({}, 'R1'), 'A', model).keys).toEqual(['R1', 'LHM']);
    // And the same every time.
    for (let i = 0; i < 3; i++) expect(trace(twoThumbs(), 'An', model).keys[0]).toBe('L1');
  });

  it('chooses again for each capital of a word, the one after a capital included', () => {
    // `A` takes the shift key; `R`, after it, the right thumb, as the left one would press L1 then L0.
    expect(trace(twoThumbs(), 'AR', model)).toMatchObject({
      out: 'AR',
      keys: ['L1', 'LHM', 'R1', 'L0'],
    });
    // `R` takes the right thumb; `A` too, as L1 right after L0 is the left thumb twice.
    expect(trace(twoThumbs(), 'RA', model)).toMatchObject({
      out: 'RA',
      keys: ['R1', 'L0', 'R1', 'LHM'],
    });
    // Each word starts a new choice: the capital at the start of the second is typed as the first.
    expect(trace(twoThumbs(), 'Ra Ra', model).keys).toEqual([
      'R1',
      'L0',
      'LHM',
      'R0',
      'R1',
      'L0',
      'LHM',
    ]);
  });

  it('weighs a thumb against a home row one-shot by their effort and pairs', () => {
    // The shift key on the left pinky's home key, and a one-shot Shift on the right inner thumb.
    const pinky = twoThumbs({ L1: kp('x'), LHP: SK }, 'LHP');
    // The thumb costs no effort: it is taken over the shift key.
    expect(trace(pinky, 'A', model).keys).toEqual(['R1', 'LHM']);
    // With the letter on the right thumb, R1 would make a same-finger pair: the pinky it is.
    const thumbLetter = twoThumbs({ L0: kp(' '), L1: kp('x'), LHP: SK, R0: kp('r') }, 'LHP');
    thumbLetter.keys.space = 'L0';
    expect(trace(thumbLetter, 'R', model).keys).toEqual(['LHP', 'R0']);
  });

  it('takes the one-shot Shift of the other hand when the typing hand’s is on the letter’s finger', () => {
    // One-shot Shifts on both pinkies' home keys, the left one the shift key, and no thumb's.
    const pinkies = twoThumbs({ L1: kp('x'), R1: kp('y'), LHP: SK, RHP: SK, LTP: kp('p') }, 'LHP');
    // `P` is on the left pinky: LHP then LTP is a same-finger pair, so the right pinky shifts.
    expect(trace(pinkies, 'P', model).keys).toEqual(['RHP', 'LTP']);
    // `A` is on the left middle finger: both cost the same, and the shift key is kept.
    expect(trace(pinkies, 'A', model).keys).toEqual(['LHP', 'LHM']);
    // `N` is on the right index: the left pinky's, the shift key, makes no pair either.
    expect(trace(pinkies, 'N', model).keys).toEqual(['LHP', 'RHI']);
  });

  it('weighs a held Shift against a one-shot one', () => {
    // Home row mods hold Shift on both index fingers; R1 is the one-shot shift key; `e` on R0.
    const mods = withMods(
      twoThumbs(
        { L0: kp(' '), L1: kp('x'), LHI: kp('t'), RHI: kp('n'), RHM: kp('m'), R0: kp('e') },
        'R1',
      ),
    );
    mods.keys.space = 'L0';
    // `T` on the left index: the thumb's one-shot Shift costs no effort.
    const t = trace(mods, 'T', model);
    expect(t).toMatchObject({ out: 'T', keys: ['R1', 'LHI'] });
    expect(held(t)).toEqual([]);
    // `E` on the right thumb: R1 then R0 is the right thumb twice, so the left index holds Shift.
    const e = trace(mods, 'E', model);
    expect(e).toMatchObject({ out: 'E', keys: ['LHI', 'R0'] });
    expect(held(e)).toEqual(['LHI']);
  });

  it('presses the only Shift a layout has, whatever it costs', () => {
    const one = twoThumbs({ L1: kp('x') }, 'R1');
    one.keys.space = 'R0';
    const single = { ...one, layers: [{ ...one.layers[0] }] };
    single.layers[0].bindings = { ...single.layers[0].bindings, R0: kp('r'), L0: kp(' ') };
    single.keys.space = 'L0';
    // R1 then R0 is the right thumb twice, and there is no other Shift.
    expect(trace(single, 'R', model).keys).toEqual(['R1', 'R0']);
  });

  it('keeps a declared rule: its first way that some key gives, the cheapest key of that way', () => {
    const mods = withMods(
      twoThumbs(
        { L0: kp(' '), L1: kp('x'), LHI: kp('t'), RHI: kp('n'), RHM: kp('m'), R0: kp('e') },
        'R1',
      ),
    );
    mods.keys.space = 'L0';
    // One-shot first: R1, though it makes a same-finger pair with R0.
    const sticky = {
      ...mods,
      typingRules: { shift: [{ way: 'sk' as const }, { way: 'hold' as const }] },
    };
    expect(trace(sticky, 'E', model).keys).toEqual(['R1', 'R0']);
    // Held first: the cheaper of the two index fingers, the left one for a letter on the right.
    const hold = {
      ...mods,
      typingRules: { shift: [{ way: 'hold' as const }, { way: 'sk' as const }] },
    };
    const t = trace(hold, 'E', model);
    expect(t.keys).toEqual(['LHI', 'R0']);
    expect(held(t)).toEqual(['LHI']);
    // One-shot only, with two one-shot Shifts: the cheaper of them.
    const two = { ...twoThumbs(), typingRules: { shift: [{ way: 'sk' as const }] } };
    expect(trace(two, 'R', model).keys).toEqual(['R1', 'L0']);
  });

  it('chooses each Shift of a way on its own: a shifted accent, then its capital', () => {
    // Shift held on both index fingers; the accent on the left index, `¨` with Shift; `e` on the
    // right middle finger.
    const accent = withMods({
      format: 'layerbench/layout@1',
      name: 'A shifted accent',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            L0: kp(' '),
            LTI: { kind: 'dead_key', diacritic: '´', shifted: '¨' },
            LHI: kp('t'),
            RHI: kp('n'),
            RTM: kp('e'),
          },
        },
      ],
    });
    const t = trace(accent, 'Ë', model);
    // The right index holds Shift for the accent and again for the letter: the left one, after the
    // accent on the left index, would be the same finger twice.
    expect(t).toMatchObject({ out: 'Ë', keys: ['RHI', 'LTI', 'RHI', 'RTM'] });
    expect(held(t)).toEqual(['RHI', 'RHI']);
  });

  it('chooses a one-shot Shift with the rest of the word, as a layer key is', () => {
    // `A` alone ties, and keeps the shift key; `r` after it on L0 would make L1, LHM, L0 a
    // same-thumb skipgram, so the word takes R1.
    expect(trace(twoThumbs(), 'A', model).keys).toEqual(['L1', 'LHM']);
    expect(trace(twoThumbs(), 'Ar', model)).toMatchObject({
      out: 'Ar',
      keys: ['R1', 'LHM', 'L0'],
    });
  });

  it('takes either Shift, the right one as the left', () => {
    // The left thumb taps the left Shift, the right thumb the right one.
    const sides = twoThumbs({ R1: { kind: 'sk', mod: 'RSHIFT' } });
    expect(trace(sides, 'R', model)).toMatchObject({ out: 'R', keys: ['R1', 'L0'] });
    expect(trace(sides, 'Ar', model)).toMatchObject({ out: 'Ar', keys: ['R1', 'LHM', 'L0'] });
    // A layout whose only Shift is the right one types its capitals with it.
    const right = twoThumbs({ L1: kp('x'), R1: { kind: 'sk', mod: 'RSHIFT' } }, 'R1');
    expect(trace(right, 'A', model)).toMatchObject({ out: 'A', keys: ['R1', 'LHM'] });
    // Held, too: the right index holds the right Shift for `E` on the right thumb.
    const held = twoThumbs({
      L1: kp('x'),
      R0: kp('e'),
      RHM: kp('m'),
      RHI: { kind: 'hold_tap', tap: kp('n'), hold: { kind: 'mod', mod: 'RSHIFT' } },
    });
    held.keys = { space: 'L0' };
    held.layers[0].bindings.L0 = kp(' ');
    const e = trace(held, 'E', model);
    expect(e).toMatchObject({ out: 'E', keys: ['RHI', 'R0'] });
  });

  it('weighs a combo that taps a one-shot Shift by the physical keys it presses', () => {
    // The only key Shift is R1, which would press the right thumb twice for `R` on R0; the combo
    // of the left top ring and pinky taps one too, but with two keys: a one-key Shift is fewer
    // physical presses than the chord, even where it makes a same-finger pair.
    const combo: Layout = {
      ...twoThumbs({ L0: kp(' '), L1: kp('x'), R0: kp('r'), LTR: kp('w'), LTP: kp('q') }, 'R1'),
      combos: [{ id: 'shift', keys: ['LTR', 'LTP'], binding: SK }],
    };
    combo.keys.space = 'L0';
    const t = trace(combo, 'R', model);
    expect(t).toMatchObject({ out: 'R', keys: ['R1', 'R0'] });
    expect(t.presses).toBe(2);
  });

  it('types a capital with a combo that taps a one-shot Shift where no key can give it', () => {
    // Shift is held on R1, a right thumb that cannot be held while R0, the other right thumb, types
    // `r`: the combo of the left top ring and pinky is the way, one event of two physical keys.
    const combo: Layout = {
      ...twoThumbs(
        {
          L0: kp(' '),
          L1: kp('x'),
          R0: kp('r'),
          R1: { kind: 'mod', mod: 'LSHIFT' },
          LTR: kp('w'),
          LTP: kp('q'),
        },
        'R1',
      ),
      combos: [{ id: 'shift', keys: ['LTR', 'LTP'], binding: SK }],
    };
    combo.keys.space = 'L0';
    combo.keys.shift = { key: 'R1', kind: 'hold' };
    const t = trace(combo, 'R', model);
    expect(t).toMatchObject({ out: 'R', keys: ['combo:shift', 'R0'] });
    expect(t.presses).toBe(2);
  });

  it('weighs two chords that tap a one-shot Shift by the same-finger pairs they make', () => {
    // No Shift key: the first chord listed has the top key of the left middle finger, which `a` is
    // under, so the chord on the other hand is the one.
    const chords: Layout = {
      ...twoThumbs({ L1: kp('x'), R1: kp('y') }),
      combos: [
        { id: 'same-finger', keys: ['LTM', 'LTR'], binding: SK },
        { id: 'other-hand', keys: ['RTM', 'RTR'], binding: SK },
      ],
    };
    delete chords.keys.shift;
    expect(trace(chords, 'A', model)).toMatchObject({
      out: 'A',
      keys: ['combo:other-hand', 'LHM'],
    });
  });

  it('takes a held Shift of the typing hand where it costs less effort than the other hand’s', () => {
    // Shift held on the left index's home key and on the right pinky's top key, and no shift key:
    // for `A` on the left middle finger the old order took the other hand's, now the cheaper one.
    const hold = { kind: 'mod' as const, mod: 'LSHIFT' as const };
    const effort = twoThumbs({
      L1: kp('x'),
      R1: kp('y'),
      LHI: { kind: 'hold_tap', tap: kp('t'), hold },
      RTP: { kind: 'hold_tap', tap: kp('p'), hold },
    });
    effort.keys = { space: 'R0' };
    const t = trace(effort, 'A', model);
    expect(t).toMatchObject({ out: 'A', keys: ['LHI', 'LHM'] });
    expect(held(t)).toEqual(['LHI']);
  });

  it('chooses no Shift where the text is folded', () => {
    expect(trace(twoThumbs(), 'R').keys).toEqual(['L0']);
  });
});

describe('a Repeat on a one-shot layer', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const REPEAT: Binding = { kind: 'key_repeat' };
  /**
   * Shaped as the owner's Magic Gust: a 1333+2 board, space on L0, and RBM and RBR tapping the
   * one-shot Alpha 2 and Alpha 3, where L1 repeats and `z` and `x` are; the base layer's letters as
   * Magic Gust's. The owner's own Magic Gust is below.
   */
  const gust = (
    extra: Partial<Layout> = {},
    alpha3: Record<string, Binding> = { L1: REPEAT },
  ): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Repeat on a one-shot layer',
    hostLocale: 'symbols',
    geometry: { preset: '1333+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          R0: kp('e'),
          LTM: kp('l'),
          RTM: kp('o'),
          RTR: kp('h'),
          RHM: kp('a'),
          RBM: { kind: 'sl', layer: 'alpha-2' },
          RBR: { kind: 'sl', layer: 'alpha-3' },
        },
      },
      { id: 'alpha-2', bindings: { L1: REPEAT, LBM: kp('z'), LHR: kp('x') } },
      { id: 'alpha-3', bindings: { ...alpha3, LBM: kp('z'), LHR: kp('x') } },
    ],
    repeatPolicy: { doubledLetters: 'repeatKey' },
    ...extra,
  });
  const ONE_SHOTS = ['RBM', 'RBR'];
  const repeats = (t: ReturnType<typeof trace>) =>
    t.steps.filter((s) => s.keyKind === 'repeat').length;

  it('is a way to type a doubled letter, two presses with the layer key that reaches it', () => {
    // `z` is on the one-shot layers too, for the same two presses: the Repeat is the one taken.
    for (const word of ['zz', 'xx']) {
      const t = trace(gust(), word);
      expect(t.out).toBe(word);
      expect(t.presses).toBe(4);
      expect(ONE_SHOTS).toContain(t.keys[0]);
      expect(ONE_SHOTS).toContain(t.keys[2]);
      expect(t.keys[3]).toBe('L1');
      expect(repeats(t)).toBe(1);
    }
  });

  it('is found on whichever one-shot layer has it', () => {
    // Alpha 3 has no Repeat: Alpha 2's is the one, after `z` from either layer.
    const t = trace(gust({}, {}), 'zz');
    expect(t).toMatchObject({ out: 'zz', presses: 4 });
    expect(t.keys.slice(2)).toEqual(['RBM', 'L1']);
  });

  it('is taken for a letter of the base layer too: two taps on two fingers against one finger tapping twice', () => {
    const t = trace(gust(), 'hello');
    expect(t.out).toBe('hello');
    expect(t.presses).toBe(6);
    expect(t.keys.slice(0, 3)).toEqual(['RTR', 'R0', 'LTM']);
    expect(ONE_SHOTS).toContain(t.keys[3]);
    expect(t.keys[4]).toBe('L1');
    expect(repeats(t)).toBe(1);
  });

  it('is taken the same where the layout declares the repeat key first', () => {
    const declared = gust({
      typingRules: { doubledLetters: [{ way: 'repeatKey' }, { way: 'tapTwice' }] },
    });
    const t = trace(declared, 'hello');
    expect(t.presses).toBe(6);
    expect(t.keys).toEqual(trace(gust(), 'hello').keys);
  });

  it('is left for tapping the letter again where the layout says to try that first', () => {
    const declared = gust({
      typingRules: { doubledLetters: [{ way: 'tapTwice' }, { way: 'repeatKey' }] },
    });
    expect(trace(declared, 'hello')).toMatchObject({
      out: 'hello',
      keys: ['RTR', 'R0', 'LTM', 'LTM', 'RTM'],
      presses: 5,
    });
  });

  it('is no way at all where the layout, or the options, tap twice', () => {
    const taps = gust({ repeatPolicy: { doubledLetters: 'tapTwice' } });
    expect(trace(taps, 'zz').keys.slice(1)).toEqual(['LBM', trace(taps, 'zz').keys[2], 'LBM']);
    expect(repeats(trace(taps, 'zz'))).toBe(0);
    expect(repeats(trace(gust(), 'zz', { repeatPolicy: 'tap_twice' }))).toBe(0);
  });

  /**
   * The owner's Magic Gust as they saved it on 2026-11-10 (`packages/core/fixtures/magic-gust.json`,
   * its author left out): a real Repeat on Alpha 2's RBR and Alpha 3's RBM, each reached by the other
   * key's one-shot, and doubled letters by the repeat key in its repeat policy. Its `keys.shift`
   * says R1 is held while R1 taps a one-shot Shift; that is the owner's file, kept as it is, and no
   * test here types a capital with it.
   */
  const magicGust = parseLayout(
    JSON.parse(readFileSync(new URL('../../fixtures/magic-gust.json', import.meta.url), 'utf8')),
  );
  const firstRepeat = (declared: boolean) => {
    const layout = declared
      ? {
          ...magicGust,
          typingRules: {
            doubledLetters: [{ way: 'repeatKey' as const }, { way: 'tapTwice' as const }],
          },
        }
      : magicGust;
    return (word: string) => trace(layout, word);
  };

  it("takes Magic Gust's Repeat on either one-shot layer, two presses against one finger tapping twice, declared or not", () => {
    for (const declared of [false, true]) {
      const typed = firstRepeat(declared);
      // `l` is on LTI: Alpha 2's Repeat, through RBM.
      expect(typed('hello')).toMatchObject({
        out: 'hello',
        keys: ['RTR', 'R0', 'LTI', 'RBM', 'RBR', 'RHR'],
        presses: 6,
      });
      // After `a` on RHM, Alpha 3's Repeat, through RBR: RBM there would be the middle finger twice.
      expect(typed('all')).toMatchObject({ out: 'all', keys: ['RHM', 'LTI', 'RBR', 'RBM'] });
      expect(repeats(typed('all'))).toBe(1);
      // `z` on Alpha 2: its one-shot, then the Repeat on the same layer, as the second `z`.
      const pizza = typed('pizza');
      expect(pizza).toMatchObject({ out: 'pizza', presses: 7 });
      expect(pizza.keys.slice(4, 6)).toEqual(['RBM', 'RBR']);
      expect(repeats(pizza)).toBe(1);
    }
  });
});

describe('two taps on two fingers, against one finger tapping a key twice', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const repeats = (t: ReturnType<typeof trace>) =>
    t.steps.filter((s) => s.keyKind === 'repeat').length;
  /**
   * A 3x5+2 board shaped as the owner's Fusion: its letters on the base layer, and its Repeat on a
   * second layer, which L1, a thumb, holds. The Repeat is a held key and a press, against the
   * letter once more.
   */
  const fusion = (extra: Partial<Layout> = {}, bindings: Record<string, Binding> = {}): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Repeat on a held layer',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          L1: { kind: 'mo', layer: 'second' },
          LHM: kp('l'),
          RHM: kp('e'),
          RTM: kp('o'),
        },
      },
      { id: 'second', bindings: { RHI: { kind: 'key_repeat' }, ...bindings } },
    ],
    ...extra,
  });
  const TAPPED = ['LHM', 'LHM'];
  const REPEATED = ['LHM', 'L1', 'RHI'];

  it('uses the Repeat key on a held layer for a doubled letter, though it is a press dearer', () => {
    const t = trace(fusion(), 'll');
    expect(t).toMatchObject({ out: 'll', keys: REPEATED, presses: 3 });
    expect(repeats(t)).toBe(1);
    // A doubled letter, and nothing else of the word.
    const hello = trace(fusion(), 'hello');
    expect(repeats(hello)).toBe(1);
  });

  it('uses it where the layout declares the repeat key first, as when it declares nothing', () => {
    const first = fusion({ typingRules: { doubledLetters: [{ way: 'repeatKey' }] } });
    expect(trace(first, 'll').keys).toEqual(REPEATED);
  });

  it('does not use it where the layout taps twice, or the options do', () => {
    const taps = fusion({ repeatPolicy: { doubledLetters: 'tapTwice' } });
    expect(trace(taps, 'll').keys).toEqual(TAPPED);
    expect(trace(fusion(), 'll', { repeatPolicy: 'tap_twice' }).keys).toEqual(TAPPED);
  });

  it('does not use it where the rule has the repeat key off, or taps twice first', () => {
    const off = fusion({
      typingRules: { doubledLetters: [{ way: 'repeatKey', enabled: false }, { way: 'tapTwice' }] },
    });
    expect(trace(off, 'll').keys).toEqual(TAPPED);
    const tapsFirst = fusion({
      typingRules: { doubledLetters: [{ way: 'tapTwice' }, { way: 'repeatKey' }] },
    });
    expect(trace(tapsFirst, 'll').keys).toEqual(TAPPED);
  });

  it('taps the letter again where the layout has no Repeat key', () => {
    const none = fusion({}, { RHI: kp('x') });
    expect(trace(none, 'll')).toMatchObject({ out: 'll', keys: TAPPED });
  });

  it('keeps the order set by hand for a letter, whatever the repeat key costs', () => {
    const t = trace(fusion(), 'll', { typingPaths: { l: [{ producer: 'direct:base/LHM' }] } });
    expect(t.keys).toEqual(TAPPED);
  });

  it('types a word with no doubled letter as it was, the Repeat never pressed', () => {
    const t = trace(fusion(), 'lo');
    expect(t).toMatchObject({ out: 'lo', keys: ['LHM', 'RTM'] });
    expect(repeats(t)).toBe(0);
  });

  it('taps the key again for the third letter of three, not the Repeat key twice in a row', () => {
    const base: Layout = {
      ...fusion(),
      layers: [
        {
          ...fusion().layers[0],
          bindings: { ...fusion().layers[0].bindings, L1: { kind: 'key_repeat' } },
        },
      ],
    };
    // A Repeat on a thumb: pressing it again right after itself is a repeated tap too.
    expect(trace(base, 'lll').keys).toEqual(['LHM', 'L1', 'LHM']);
  });

  describe('a Repeat on a layer that is not reached directly', () => {
    /**
     * The Repeat is on `third`. Thumb L1 holds `second`, and on `second` the thumb R0 holds `third`;
     * with `direct`, the base layer has a hold on `third` of its own as well.
     */
    const behind = (direct: boolean, extra: Partial<Layout> = {}): Layout => {
      const f = fusion();
      return {
        ...f,
        layers: [
          {
            ...f.layers[0],
            bindings: {
              ...f.layers[0].bindings,
              ...(direct ? { R0: { kind: 'mo' as const, layer: 'third' } } : {}),
            },
          },
          { id: 'second', bindings: { R0: { kind: 'mo' as const, layer: 'third' } } },
          { id: 'third', bindings: { RHI: { kind: 'key_repeat' as const } } },
        ],
        ...extra,
      };
    };

    it('is used where a key of the layer the press is made on brings its layer on', () => {
      const t = trace(behind(true), 'll');
      expect(t).toMatchObject({ out: 'll', keys: ['LHM', 'R0', 'RHI'] });
      expect(repeats(t)).toBe(1);
    });

    it('is ignored where its layer comes only by way of a third, as it was, and the letter is tapped again', () => {
      const t = trace(behind(false), 'll');
      expect(t).toMatchObject({ out: 'll', keys: TAPPED });
      expect(repeats(t)).toBe(0);
    });

    it('is ignored there too where the layout declares the repeat key first', () => {
      const declared = behind(false, { typingRules: { doubledLetters: [{ way: 'repeatKey' }] } });
      expect(trace(declared, 'll').keys).toEqual(TAPPED);
    });

    it('is ignored where its layer has a key of its own on another layer and a condition as well', () => {
      const f = fusion();
      const both: Layout = {
        ...f,
        layers: [
          {
            ...f.layers[0],
            bindings: { ...f.layers[0].bindings, R0: { kind: 'mo', layer: 'third' } },
          },
          { id: 'second', bindings: { RHI: { kind: 'mo', layer: 'extras' } } },
          { id: 'third', bindings: {} },
          { id: 'extras', bindings: { RHI: { kind: 'key_repeat' } } },
        ],
        conditionalLayers: [{ if: ['second', 'third'], then: 'extras' }],
        typingRules: { doubledLetters: [{ way: 'repeatKey' }, { way: 'tapTwice' }] },
      };
      // Extras comes by `second`, or as `second` and `third` are held together: neither is direct.
      expect(trace(both, 'll').keys).toEqual(TAPPED);
    });

    it('is ignored where its layer comes on only as two others are held together', () => {
      const f = fusion();
      const both: Layout = {
        ...f,
        layers: [
          {
            ...f.layers[0],
            bindings: { ...f.layers[0].bindings, R0: { kind: 'mo', layer: 'third' } },
          },
          { id: 'second', bindings: {} },
          { id: 'third', bindings: {} },
          { id: 'extras', bindings: { RHI: { kind: 'key_repeat' } } },
        ],
        conditionalLayers: [{ if: ['second', 'third'], then: 'extras' }],
      };
      expect(trace(both, 'll').keys).toEqual(TAPPED);
    });
  });

  describe('where there is no Repeat key to use, or it is off, a letter on a second layer changes nothing', () => {
    /** `l` is on the base layer and, under the held thumb, on a home key of `second` as well. */
    const copy = (extra: Partial<Layout> = {}, repeat = false): Layout => {
      const f = fusion();
      return {
        ...f,
        layers: [
          f.layers[0],
          {
            id: 'second',
            bindings: { RHM: kp('l'), ...(repeat ? { RHI: { kind: 'key_repeat' as const } } : {}) },
          },
        ],
        ...extra,
      };
    };

    it('taps the key again where the layout has no Repeat key', () => {
      expect(trace(copy(), 'll').keys).toEqual(TAPPED);
    });

    it('taps the key again where the layout taps twice, or the options do, or the rule has the Repeat off', () => {
      const taps = copy({ repeatPolicy: { doubledLetters: 'tapTwice' } }, true);
      expect(trace(taps, 'll').keys).toEqual(TAPPED);
      expect(trace(copy({}, true), 'll', { repeatPolicy: 'tap_twice' }).keys).toEqual(TAPPED);
      const off = copy(
        {
          typingRules: {
            doubledLetters: [{ way: 'repeatKey', enabled: false }, { way: 'tapTwice' }],
          },
        },
        true,
      );
      expect(trace(off, 'll').keys).toEqual(TAPPED);
    });

    it('uses the Repeat key rather than the copy of the letter where there is one', () => {
      expect(trace(copy({}, true), 'll').keys).toEqual(REPEATED);
    });
  });

  it('still takes one press over two for a character that is not typed again', () => {
    // `z` is on a bottom row pinky, and on a second layer under a held thumb, on a home key: the
    // one press is taken. Only a key tapped again for the same character weighs three.

    const two: Layout = {
      ...fusion(),
      layers: [
        {
          ...fusion().layers[0],
          bindings: { ...fusion().layers[0].bindings, LBP: kp('z') },
        },
        { id: 'second', bindings: { RHM: kp('z') } },
      ],
    };
    expect(trace(two, 'z')).toMatchObject({ out: 'z', keys: ['LBP'] });
  });
});

describe('a capital on the layer its Shift key taps for', () => {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  const shift: Binding = { kind: 'mod', mod: 'LSHIFT' };
  /**
   * A board whose R1 holds Shift and taps a one-shot Accents, where `é` and `ã` are. L1 holds Shift
   * too, or is `l1`.
   */
  const board = (
    l1: Binding = { kind: 'hold_tap', tap: { kind: 'key_repeat' }, hold: shift },
  ): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Shift taps Accents',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0', shift: { key: 'R1', kind: 'hold' } },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          L1: l1,
          R1: { kind: 'hold_tap', tap: { kind: 'sl', layer: 'accents' }, hold: shift },
          LHM: kp('a'),
          LHI: kp('t'),
          RHI: kp('n'),
          RHM: kp('e'),
        },
      },
      { id: 'accents', bindings: { LHM: kp('ã'), RHM: kp('é') } },
    ],
  });
  const model = { caseMode: 'model' as const };
  const held = (t: ReturnType<typeof trace>) =>
    t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key);

  it('holds the other Shift thumb, never the one it taps for the layer', () => {
    // A thumb before a home row Shift, whichever hand types the letter.
    const thumbs = withMods(board());
    for (const [capital, letter] of [
      ['É', 'RHM'],
      ['Ã', 'LHM'],
    ]) {
      const t = trace(thumbs, capital, model);
      expect(t.out).toBe(capital);
      expect(t.keys).toEqual(['L1', 'R1', letter]);
      expect(held(t)).toEqual(['L1']);
    }
    // A plain capital still holds the Shift key.
    expect(trace(thumbs, 'E', model)).toMatchObject({ out: 'E', keys: ['R1', 'RHM'] });
  });

  it('holds the other Shift thumb when the thumb with the Shift key types the letter', () => {
    const thumbLetter = board();
    const t = trace(
      {
        ...thumbLetter,
        layers: [
          {
            ...thumbLetter.layers[0],
            bindings: { ...thumbLetter.layers[0].bindings, R0: kp('r') },
          },
          ...thumbLetter.layers.slice(1),
        ],
      },
      'R',
      model,
    );
    expect(t).toMatchObject({ out: 'R', keys: ['L1', 'R0'] });
    expect(held(t)).toEqual(['L1']);
  });

  it('holds no Shift on another thumb of the hand that taps for the layer', () => {
    // R1 only taps Accents, and R2 beside it is the Shift key: the right thumb cannot do both.
    const threeThumbs: Layout = {
      ...board(),
      geometry: { preset: '3x5+3' },
      keys: { space: 'L0', shift: { key: 'R2', kind: 'hold' } },
      layers: [
        {
          id: 'base',
          bindings: {
            ...board().layers[0].bindings,
            R1: { kind: 'sl', layer: 'accents' },
            R2: { kind: 'hold_tap', tap: { kind: 'key_repeat' }, hold: shift },
          },
        },
        ...board().layers.slice(1),
      ],
    };
    const t = trace(threeThumbs, 'É', model);
    expect(t).toMatchObject({ out: 'É', keys: ['L1', 'R1', 'RHM'] });
    expect(held(t)).toEqual(['L1']);
  });

  it("holds the other hand's home row Shift when no other thumb holds Shift", () => {
    const t = trace(withMods(board(kp('x'))), 'É', model);
    expect(t.out).toBe('É');
    expect(t.keys).toEqual(['LHI', 'R1', 'RHM']);
    expect(held(t)).toEqual(['LHI']);
  });

  it('cannot type it when no other key holds Shift', () => {
    const t = trace(board(kp('x')), 'É', model);
    expect(t.out).toBe('');
    expect(t.coverage.unproducible.get('É')).toBe(1);
  });

  it.each(BUNDLED_LAYOUTS.filter((l) => !givesShift(l)).map((l) => [l.id, l] as const))(
    'types on %s no capital E in the Shift case mode: no key gives it Shift',
    (_id, layout) => {
      const t = trace(layout, 'E', model);
      expect(t.out).toBe('');
      expect(t.coverage.unproducible.get('E')).toBe(1);
    },
  );

  it.each(BUNDLED_LAYOUTS.map((l) => [l.id, l] as const))(
    'types on %s every capital of a letter it types, holding no key it presses, where it has a Shift',
    (_id, layout) => {
      const compiled = compileLayout(layout);
      // No key gives it Shift, so there is none to hold: a capital is typed by a key of its own,
      // or not at all.
      if (!givesShift(layout)) return;
      const members = (id: string) => {
        const at = compiled.positions.find((p) => p.id === id);
        return at ? at.members.map((i) => compiled.positions[i].id) : [id];
      };
      const key = (id: string) => compiled.keys[compiled.keyIndex.get(id) as number];
      // A thumb holding a key down presses no other key.
      const blocked = (down: Set<string>, id: string) =>
        down.has(id) ||
        (key(id).thumb && [...down].some((d) => key(d).thumb && key(d).hand === key(id).hand));
      for (const c of 'abcdefghijklmnopqrstuvwxyzàáâãäçèéêëìíîïñòóôõöùúûüýÿæœ') {
        const typed = explain(compiled, c, opts)
          .steps.map((s) => s.symbols)
          .join('');
        if (typed !== c) continue;
        const capital = c.toUpperCase();
        const { steps } = explain(compiled, capital, { ...opts, ...model });
        const down = new Set<string>();
        const clashes: string[] = [];
        for (const s of steps) {
          if (s.kind === 'hold_release') {
            for (const k of members(s.key)) down.delete(k);
            continue;
          }
          for (const k of members(s.key)) if (blocked(down, k)) clashes.push(k);
          if (s.kind === 'hold_press') for (const k of members(s.key)) down.add(k);
        }
        expect([capital, steps.map((s) => s.symbols).join(''), clashes]).toEqual([
          capital,
          capital,
          [],
        ]);
      }
    },
  );
});

describe('the key tapped for a layer, chosen word by word', () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  const sl = (layer: string) => ({ kind: 'sl' as const, layer });
  /**
   * Three keys tap Alpha 2 on the right bottom row: index (effort 1), middle and ring (2 each). The
   * letters around them sit on those fingers: l on the index top, n on the index home, o on the
   * middle top, y on Alpha 2's middle home.
   */
  const threeWays = (
    alpha1: Layout['layers'][number]['bindings'] = {},
    extra: Partial<Layout> = {},
  ): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Three ways',
    hostLocale: 'symbols',
    geometry: { preset: '1333+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'alpha1',
        name: 'Alpha 1',
        bindings: {
          L0: kp(' '),
          RTI: kp('l'),
          RTM: kp('o'),
          RHI: kp('n'),
          RBI: sl('alpha2'),
          RBM: sl('alpha2'),
          RBR: sl('alpha2'),
          ...alpha1,
        },
      },
      {
        id: 'alpha2',
        name: 'Alpha 2',
        bindings: { '*': { kind: 'trans' }, LTM: kp('q'), RHM: kp('y') },
      },
    ],
    ...extra,
  });

  it('keeps the first key when no other does better', () => {
    expect(trace(threeWays(), 'q').keys).toEqual(['RBI', 'LTM']);
  });

  it('takes the key whose finger did not just press another key', () => {
    expect(trace(threeWays(), 'lq').keys).toEqual(['RTI', 'RBM', 'LTM']);
  });

  it('looks at the presses after it too, one press apart', () => {
    expect(trace(threeWays(), 'qo').keys).toEqual(['RBI', 'LTM', 'RTM']);
    expect(trace(threeWays(), 'qn').keys).toEqual(['RBM', 'LTM', 'RHI']);
    expect(trace(threeWays(), 'lqo').keys).toEqual(['RTI', 'RBR', 'LTM', 'RTM']);
  });

  it('avoids the letter it is tapped for, on the layer it reaches', () => {
    expect(trace(threeWays(), 'ly').keys).toEqual(['RTI', 'RBR', 'RHM']);
  });

  it('chooses each word on its own', () => {
    for (const crossWord of ['reset', 'bridge'] as const) {
      const t = trace(threeWays(), 'l q', { crossWord });
      expect(t.keys).toEqual(['RTI', 'L0', 'RBI', 'LTM']);
    }
    // A character the layout cannot type ends the word just as a space does.
    expect(trace(threeWays(), 'lßq').keys).toEqual(['RTI', 'RBI', 'LTM']);
  });

  it('takes no key that leaves the board differently or is held', () => {
    const slow = threeWays({ RBM: { kind: 'sl', layer: 'alpha2', quickRelease: false } });
    expect(trace(slow, 'lq').keys).toEqual(['RTI', 'RBR', 'LTM']);
    const held = threeWays({ RBM: { kind: 'mo', layer: 'alpha2' }, RBR: kp('.') });
    expect(trace(held, 'lq').keys).toEqual(['RTI', 'RBI', 'LTM']);
  });

  describe('takes no key that could not be pressed with what is held', () => {
    const shift: Binding = { kind: 'mod', mod: 'LSHIFT' };
    const nav = sl('nav');
    /** `nav` has `;`, and `:` with Shift, on the right index's home key. */
    const board = (base: Record<string, Binding>, keys: Partial<Layout['keys']> = {}): Layout => ({
      format: 'layerbench/layout@1',
      name: 'Held keys',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'LHP', ...keys },
      layers: [
        { id: 'base', bindings: { LHP: kp(' '), ...base } },
        {
          id: 'nav',
          bindings: { '*': { kind: 'trans' }, RHI: { kind: 'kp', symbol: ';', shifted: ':' } },
        },
      ],
    });
    const both: Binding = { kind: 'hold_tap', tap: nav, hold: shift };
    const sticky: Binding = { kind: 'sk', mod: 'LSHIFT' };
    const byRBI = { shift: { key: 'RBI', kind: 'sk' as const } };
    const inBothModes = (layout: Layout, text: string, keys: string[]) => {
      for (const caseMode of ['fold', 'model'] as const) {
        const t = trace(layout, text, { caseMode });
        expect(t.out).toBe(text);
        expect(t.keys).toEqual(keys);
      }
    };

    it('the key that holds Shift, nor the thumb beside it', () => {
      inBothModes(board({ L1: both, LBM: nav }), ':', ['L1', 'LBM', 'RHI']);
      inBothModes(board({ L0: shift, L1: nav, RBI: nav }), ':', ['L0', 'RBI', 'RHI']);
    });

    it('but any other, and that one once it is let go', () => {
      inBothModes(board({ L1: both, LBM: nav, R0: nav }), ':', ['L1', 'R0', 'RHI']);
      inBothModes(board({ L1: both, LBM: nav }), ':;', ['L1', 'LBM', 'RHI', 'L1', 'RHI']);
    });

    it('and holds Shift elsewhere where that makes the cheaper tap', () => {
      inBothModes(board({ L1: both, LBM: nav, LHR: shift }), ':', ['LHR', 'L1', 'RHI']);
    });

    it('for a one-shot Shift, a key held for a layer or the thumb beside it', () => {
      const hold: Binding = { kind: 'mo', layer: 'nav' };
      const beside = board({ L1: hold, L0: sticky, RBI: sticky }, byRBI);
      inBothModes(beside, ';:', ['L1', 'RHI', 'RBI', 'RHI']);
      const itself = board({ L1: { kind: 'hold_tap', tap: sticky, hold }, RBI: sticky }, byRBI);
      inBothModes(itself, ';:', ['L1', 'RHI', 'RBI', 'RHI']);
      inBothModes(itself, ':', ['L1', 'L1', 'RHI']);
    });

    it('a key held for a layer that a switch has turned off since', () => {
      const hold: Binding = { kind: 'mo', layer: 'nav' };
      const layout = board({ L1: { kind: 'hold_tap', tap: sticky, hold }, RBI: sticky }, byRBI);
      layout.layers[1].bindings.RTI = { kind: 'to', layer: 'sym' };
      layout.layers.push({
        id: 'sym',
        bindings: { '*': { kind: 'trans' }, LHI: { kind: 'kp', symbol: '/', shifted: '?' } },
      });
      inBothModes(layout, ';/?', ['L1', 'RHI', 'RTI', 'LHI', 'RBI', 'LHI']);
    });
  });

  it('weighs a declared way in like any other, which it beats only on a tie', () => {
    const declared = threeWays(
      {},
      { activators: { alpha2: [{ from: 'alpha1', via: 'key:alpha1/RBR' }] } },
    );
    // Less effort beats it: the index's key costs 1, the ring's 2.
    expect(trace(declared, 'q').keys).toEqual(['RBI', 'LTM']);
    // Where the middle's and the ring's keys tie, the declared one is pressed.
    expect(trace(declared, 'lq').keys).toEqual(['RTI', 'RBR', 'LTM']);
    expect(trace(declared, 'qn').keys).toEqual(['RBR', 'LTM', 'RHI']);
  });

  it('counts the shift typed before the layer key, in model case', () => {
    const shifted = threeWays(
      { R1: { kind: 'sk', mod: 'LSHIFT' } },
      { keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } } },
    );
    const t = trace(shifted, 'lQ', { caseMode: 'model' });
    expect(t.out).toBe('lQ');
    expect(t.keys).toEqual(['RTI', 'R1', 'RBM', 'LTM']);
  });

  it('shows the key chosen, and counts each key on its own in the tables', () => {
    const t = trace(threeWays(), 'lq');
    const tap = t.steps[1];
    expect([tap.key, tap.label, tap.layer, tap.keyKind]).toEqual([
      'RBM',
      '→A2',
      'Alpha 1',
      'layer_tap',
    ]);
    const compiled = compileLayout(threeWays());
    const sim = simulate(compiled, 'lq qn q', opts);
    const taps = sim.tables.presses.presses.filter((k) => k.kind === 'layer_tap');
    expect(taps.map((k) => compiled.positions[k.pos].id)).toEqual(['RBM', 'RBI']);
    expect(sim.tables.stats.layer_taps).toBe(3);
  });
});

describe('the cheapest way to type a character, after the keys before it', () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  /** `y` under the right index on the home row (no effort) and the left pinky's bottom key (3). */
  const twoYs: Layout = {
    format: 'layerbench/layout@1',
    name: 'Two ys',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: { L0: kp(' '), RHI: kp('y'), LBP: kp('y'), RTI: kp('u'), LHM: kp('a') },
      },
    ],
  };

  it('takes the key with less effort when nothing else differs', () => {
    expect(trace(twoYs, 'y').keys).toEqual(['RHI']);
  });

  it('takes a dearer key rather than press two keys in a row with one finger', () => {
    expect(trace(twoYs, 'uy').keys).toEqual(['RTI', 'LBP']);
  });

  it('takes a dearer key rather than one finger with one press between', () => {
    expect(trace(twoYs, 'uay').keys).toEqual(['RTI', 'LHM', 'LBP']);
  });

  it('weighs the keys before, not the ones still to come', () => {
    expect(trace(twoYs, 'yu').keys).toEqual(['RHI', 'RTI']);
  });
});

describe("a tap-hold's hold, whatever it does", () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  const holdTap = (tap: Layout['layers'][number]['bindings'][string], hold: typeof tap) => ({
    kind: 'hold_tap' as const,
    tap,
    hold,
  });
  const layout = (bindings: Layout['layers'][number]['bindings'], more: Layout['layers'] = []) =>
    ({
      format: 'layerbench/layout@1',
      name: 'Holds',
      hostLocale: 'symbols',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [{ id: 'base', name: 'Base', bindings: { L0: kp(' '), ...bindings } }, ...more],
    }) as Layout;

  it('types a symbol held, as a press that comes up again', () => {
    const t = trace(layout({ LHM: holdTap(kp('a'), kp('!')) }), 'a!a');
    expect(t.out).toBe('a!a');
    expect(t.steps.map((s) => [s.key, s.kind, s.symbols])).toEqual([
      ['LHM', 'tap', 'a'],
      ['LHM', 'hold_press', '!'],
      ['LHM', 'hold_release', ''],
      ['LHM', 'tap', 'a'],
    ]);
    expect(t.presses).toBe(3);
  });

  it('counts a symbol held among the letters, not among the layer holds', () => {
    const compiled = compileLayout(layout({ LHM: holdTap(kp('a'), kp('b')) }));
    const sim = simulate(compiled, 'ab', opts);
    expect(sim.tables.stats.hold_presses).toBe(1);
    const kinds = sim.tables.presses.presses.map((k) => [k.label, k.kind]);
    expect(kinds).toEqual([
      ['a', 'alpha'],
      ['b', 'alpha'],
    ]);
  });

  it('reaches a layer through a one-shot on the hold, held and let go before the next key', () => {
    const t = trace(
      layout({ LHM: holdTap(kp('a'), { kind: 'sl', layer: 'up' }) }, [
        { id: 'up', name: 'Up', bindings: { '*': { kind: 'trans' }, RHI: kp('x') } },
      ]),
      'ax',
    );
    expect(t.out).toBe('ax');
    expect(t.steps.map((s) => [s.key, s.kind])).toEqual([
      ['LHM', 'tap'],
      ['LHM', 'hold_press'],
      ['LHM', 'hold_release'],
      ['RHI', 'tap'],
    ]);
  });
});

describe("a mod morph's modifiers", () => {
  const kp = (symbol: string) => ({ kind: 'kp' as const, symbol });
  /** A comma that is a semicolon with `mods` held, and one shift key. */
  const board = (mods: Mod[], shift: Binding): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Morph',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          L0: kp(' '),
          LHP: { kind: 'mod_morph', mods, default: kp(','), morphed: kp(';') },
          LHR: kp('a'),
          LHM: shift,
        },
      },
    ],
  });
  const sticky = (mod: Mod): Binding => ({ kind: 'sk', mod });
  const held = (mod: Mod): Binding => ({
    kind: 'hold_tap',
    tap: kp('e'),
    hold: { kind: 'mod', mod },
  });

  it('morphs when any one of them is held, as ZMK does', () => {
    for (const mods of [
      ['LSHIFT', 'RSHIFT'],
      ['RSHIFT', 'LSHIFT'],
    ] as Mod[][]) {
      for (const shift of [sticky('LSHIFT'), held('LSHIFT'), sticky('RSHIFT'), held('RSHIFT')]) {
        const t = trace(board(mods, shift), 'a;a', { caseMode: 'model' });
        expect(t.out).toBe('a;a');
        expect(t.keys.filter((k) => k !== 'LHM')).toEqual(['LHR', 'LHP', 'LHR']);
      }
    }
  });

  it("tries the choice's other modifiers when the shift key holds the other shift", () => {
    const layout: Layout = {
      ...board(['LSHIFT', 'LALT'], sticky('RSHIFT')),
      keys: { space: 'L0', shift: { key: 'LHM', kind: 'sk' } },
    };
    layout.layers[0].bindings.LHI = sticky('LALT');
    const t = trace(layout, 'a;a', { caseMode: 'model' });
    expect(t.out).toBe('a;a');
    expect(t.keys).toEqual(['LHR', 'LHI', 'LHP', 'LHR']);
  });

  it('needs a modifier the outer morph does not set aside for a morph inside it', () => {
    // The outer morph sets left Shift and left Alt aside while it runs its changed part, so the
    // inner morph is changed by left Control only.
    const inner: Binding = {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'LCTRL'],
      default: kp('-'),
      morphed: kp(';'),
    };
    const layout = board([], sticky('LSHIFT'));
    layout.layers[0].bindings.LHP = {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'LALT'],
      default: kp(','),
      morphed: inner,
    };
    layout.layers[0].bindings.LHI = sticky('LCTRL');
    const t = trace(layout, 'a;a', { caseMode: 'model' });
    expect(t.out).toBe('a;a');
    expect(t.keys).toContain('LHI');
  });

  it('reaches a layer through a morph inside a morph with a modifier the outer one does not hide', () => {
    // Command and Control rather than Shift: a sticky shift left on would make the `q` a `Q`.
    const inner: Binding = {
      kind: 'mod_morph',
      mods: ['LGUI', 'LCTRL'],
      default: kp('-'),
      morphed: { kind: 'sl', layer: 'up' },
    };
    const layout = board([], sticky('LGUI'));
    layout.layers[0].bindings.LHP = {
      kind: 'mod_morph',
      mods: ['LGUI', 'LALT'],
      default: kp(','),
      morphed: inner,
    };
    layout.layers[0].bindings.LHI = sticky('LCTRL');
    layout.layers.push({ id: 'up', bindings: { '*': { kind: 'trans' }, RHI: kp('q') } });
    const t = trace(layout, 'aqa', { caseMode: 'model' });
    expect(t.out).toBe('aqa');
    // Left Control for the inner morph, left Command for the outer one, in either order.
    expect([...t.keys].sort()).toEqual(['LHI', 'LHM', 'LHP', 'LHR', 'LHR', 'RHI']);
  });

  it('holds the other modifier when the first is still on for the letter the layer key is for', () => {
    // A sticky left Shift is still on when `q` is typed, and makes it a `Q`: left Alt is not.
    const layout = board([], sticky('LSHIFT'));
    layout.layers[0].bindings.LHP = {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'LALT'],
      default: kp(','),
      morphed: { kind: 'sl', layer: 'up' },
    };
    layout.layers[0].bindings.LHI = sticky('LALT');
    layout.layers.push({ id: 'up', bindings: { '*': { kind: 'trans' }, RHI: kp('q') } });
    const t = trace(layout, 'aqa', { caseMode: 'model' });
    expect(t.out).toBe('aqa');
    expect(t.keys).toEqual(['LHR', 'LHI', 'LHP', 'RHI', 'LHR']);
  });

  it("types a morph's plain part inside a morph without the modifiers that would change it", () => {
    // The outer morph keeps left Shift, so the inner one still sees it: `;` needs left Alt.
    const inner: Binding = {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'LCTRL'],
      default: kp(';'),
      morphed: kp('z'),
    };
    const layout = board([], sticky('LSHIFT'));
    layout.layers[0].bindings.LHP = {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'LALT'],
      keepMods: ['LSHIFT'],
      default: kp(','),
      morphed: inner,
    };
    layout.layers[0].bindings.LHI = sticky('LALT');
    const t = trace(layout, 'a;a', { caseMode: 'model' });
    expect(t.out).toBe('a;a');
    expect(t.keys).toEqual(['LHR', 'LHI', 'LHP', 'LHR']);
  });

  it('cannot morph with a modifier it does not name', () => {
    const t = trace(board(['RSHIFT'], sticky('LSHIFT')), 'a;a', { caseMode: 'model' });
    expect(t.out).toBe('aa');
    expect(t.coverage.unproducible.get(';')).toBe(1);
  });
});

describe('a layer that comes on while others are on together', () => {
  // Extras on eighteen keys: on while Numbers, held from L0, and Symbols, held from R0, are on.
  const eighteen = eighteenKeys();
  const extras = ['L0', 'R0', 'RTR'];
  const reversed = (layout: Layout): Layout => ({
    ...layout,
    conditionalLayers: [{ if: ['sym', 'num'], then: 'extras' }],
  });

  it('is reached by holding those layers one after the other', () => {
    expect(trace(eighteen, '€').keys).toEqual(extras);
  });

  it('is reached by holding them in the order its condition names them, where that can be pressed', () => {
    // Symbols' L0 holds Numbers too, so the two inner thumbs bring Extras on in either order.
    const t = trace(reversed(eighteen), '€');
    expect(t.out).toBe('€');
    expect(t.keys).toEqual(['R0', 'L0', 'RTR']);
  });

  it('is reached whatever order its condition names them in', () => {
    // With L0 only typing `=` on Symbols, Numbers cannot be held from there.
    const layers = eighteen.layers.map((l) =>
      l.id === 'sym'
        ? { ...l, bindings: { ...l.bindings, L0: { kind: 'kp', symbol: '=' } as Binding } }
        : l,
    );
    const t = trace(reversed({ ...eighteen, layers }), '€');
    expect(t.out).toBe('€');
    expect(t.keys).toEqual(extras);
  });

  it('is reached by its condition when a key that would bring it on cannot', () => {
    // The machine turns Extras off when this key holds it alone.
    const layers = eighteen.layers.map((l) =>
      l.id === 'num'
        ? { ...l, bindings: { ...l.bindings, L1: { kind: 'mo', layer: 'extras' } as Binding } }
        : l,
    );
    const t = trace({ ...eighteen, layers }, '€');
    expect(t.out).toBe('€');
    expect(t.keys).toEqual(extras);
  });

  const toggles = (bindings: Record<string, Binding>, more: Layout['layers'] = []): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Toggles',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [{ id: 'base', bindings: { L0: { kind: 'kp', symbol: ' ' }, ...bindings } }, ...more],
  });
  const tog = (layer: string): Binding => ({ kind: 'tog', layer });
  const trans: Binding = { kind: 'trans' };

  it('is reached when one of its layers is two layers away, as that layer would be alone', () => {
    // A is on only through Y, then X; B is one key away.
    const layout: Layout = {
      ...toggles({ LTP: tog('y'), RTP: tog('b') }, [
        { id: 'y', bindings: { '*': trans, LTR: tog('x') } },
        { id: 'x', bindings: { '*': trans, LTM: tog('a') } },
        { id: 'a', bindings: { '*': trans } },
        { id: 'b', bindings: { '*': trans } },
        { id: 't', bindings: { '*': trans, RHI: { kind: 'kp', symbol: '€' } } },
      ]),
      conditionalLayers: [{ if: ['a', 'b'], then: 't' }],
    };
    const t = trace(layout, '€');
    expect(t.out).toBe('€');
    expect(t.keys).toEqual(['LTP', 'LTR', 'LTM', 'RTP', 'RHI']);
  });

  it('is reached in the one order its layers can all be on in', () => {
    // Each layer is toggled from the base layer and swallows the keys of the ones after it, so only
    // d, c, b, a leaves all four on.
    const ids = [...'abcd'];
    const keys = ['LTP', 'LTR', 'LTM', 'LTI'];
    const none: Binding = { kind: 'none' };
    const layout: Layout = {
      ...toggles(Object.fromEntries(ids.map((id, i) => [keys[i], tog(id)])), [
        ...ids.map((id, i) => ({
          id,
          bindings: { '*': trans, ...Object.fromEntries(keys.slice(i + 1).map((k) => [k, none])) },
        })),
        { id: 't', bindings: { '*': trans, RHI: { kind: 'kp', symbol: '€' } } },
      ]),
      conditionalLayers: [{ if: ids, then: 't' }],
    };
    const t = trace(layout, '€');
    expect(t.out).toBe('€');
    expect(t.keys).toEqual(['LTI', 'LTM', 'LTR', 'LTP', 'RHI']);
  });

  it('is tried in its own order only when it names more layers than a document may', () => {
    // Each of ten layers is switched to from the base layer, turning the one before it off.
    const ids = [...'abcdefghij'];
    const keys = ['LTP', 'LTR', 'LTM', 'LTI', 'LTC', 'RTC', 'RTI', 'RTM', 'RTR', 'RTP'];
    const layout: Layout = {
      ...toggles(Object.fromEntries(ids.map((id, i) => [keys[i], { kind: 'to', layer: id }])), [
        ...ids.map((id) => ({ id, bindings: { '*': trans } })),
        { id: 't', bindings: { '*': trans, RHI: { kind: 'kp', symbol: '€' } } },
      ]),
      conditionalLayers: [{ if: ids, then: 't' }],
    };
    const started = performance.now();
    expect(trace(layout, '€').out).toBe('');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('is reached through a chain of layers each waiting for the one before, in a layout in code', () => {
    // c0 is toggled from the base layer; each of the next twelve comes on with the one before it
    // and its own toggle.
    const ids = Array.from({ length: 13 }, (_, i) => `c${i}`);
    const keys = ['LTP', 'LTR', 'LTM', 'LTI', 'LTC', 'LHP', 'LHR', 'LHM', 'LHI', 'LHC', 'LBP'];
    const extra = Array.from({ length: 12 }, (_, i) => `x${i}`);
    const toggleKeys = [
      ...keys,
      'LBR',
      'LBM',
      'LBI',
      'LBC',
      'RTC',
      'RTI',
      'RTM',
      'RTR',
      'RTP',
      'RHC',
    ];
    const layout: Layout = {
      ...toggles(
        {
          [toggleKeys[0]]: tog('c0'),
          ...Object.fromEntries(extra.map((id, i) => [toggleKeys[i + 1], tog(id)])),
        },
        [
          ...extra.map((id) => ({ id, bindings: { '*': trans } })),
          ...ids.map((id, i) => ({
            id,
            bindings: { '*': trans, ...(i === 12 ? { RHI: { kind: 'kp', symbol: '€' } } : {}) },
          })),
        ] as Layout['layers'],
      ),
      conditionalLayers: ids.slice(1).map((id, i) => ({ if: [ids[i], extra[i]], then: id })),
    };
    const started = performance.now();
    expect(trace(layout, '€').out).toBe('€');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('is never reached when it and another each come on only with the other', () => {
    const layout: Layout = {
      ...toggles({}, [
        { id: 'p', bindings: { '*': trans, RHI: { kind: 'kp', symbol: '€' } } },
        { id: 'q', bindings: { '*': trans } },
      ]),
      conditionalLayers: [
        { if: ['q'], then: 'p' },
        { if: ['p'], then: 'q' },
      ],
    };
    expect(trace(layout, '€').out).toBe('');
  });
});
