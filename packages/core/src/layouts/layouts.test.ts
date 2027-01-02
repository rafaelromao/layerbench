import { describe, expect, it } from 'vitest';
import { getGeometryPreset } from '../geometry/presets.js';
import { layoutLanguageCoverage, producibleSymbols } from '../lang/coverage.js';
import { layoutCategory } from '../layout/categories.js';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { Machine } from '../sim/machine.js';
import { explain } from '../sim/resolver.js';
import {
  BUNDLED_LAYOUTS,
  bundledLayout,
  CLASSIC_DEFS,
  classicLayout,
  documentedLayouts,
  SMALL_DEFS,
  tapOf,
} from './index.js';

const magicRomak = bundledLayout('magic-romak')!;

const romak = bundledLayout('romak')!;

const enthium = bundledLayout('enthium')!;

const ALPHABET = [...'abcdefghijklmnopqrstuvwxyz'];

/**
 * A layout is data, and a mistyped letter is invisible: it does not fail to compile, it just makes
 * every metric wrong. These assertions are what catch it.
 */
describe('bundled layouts', () => {
  it.each(documentedLayouts().map((l) => [l.id ?? l.name, l] as const))(
    '%s types the whole alphabet exactly once per letter',
    (_id, layout) => {
      const compiled = compileLayout(layout);
      const producible = producibleSymbols(compiled);
      const missing = ALPHABET.filter((c) => !producible.has(c));
      expect(missing).toEqual([]);
    },
  );

  it.each(BUNDLED_LAYOUTS.map((l) => [l.id ?? l.name, l] as const))(
    '%s can type a space and has a declared space key',
    (_id, layout) => {
      const compiled = compileLayout(layout);
      expect(compiled.spaceKey).toBeGreaterThanOrEqual(0);
      expect(producibleSymbols(compiled).has(' ')).toBe(true);
    },
  );

  it('has no duplicate ids or names', () => {
    const ids = BUNDLED_LAYOUTS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = BUNDLED_LAYOUTS.map((l) => l.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('cites where every borrowed letter arrangement came from', () => {
    // Attribution is the only thing these layouts are shared under.
    for (const layout of BUNDLED_LAYOUTS) {
      if (layout.author === undefined) continue;
      expect(layout.description, layout.id).toBeTruthy();
    }
  });
});

/**
 * The Numbers and Symbols layers of the author's keymap, `numbers_layer` and `symbols_layer` in
 * `zmk/definitions/keymap.dtsi` of github.com/rafaelromao/keyboards. The fixture corpora hold
 * almost none of these characters, so the golden reports cannot tell a misplaced one; this can.
 */
describe('Romak numbers and symbols', () => {
  const KEYMAP_CHARACTERS = [...'0123456789\\{}&()|[].,~#@^$"\'<>`%=:?-+_!/*'];
  const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
  const romaks = [magicRomak, romak].map((l) => [l.name, l] as const);

  it.each(romaks)('%s types every character the two layers carry', (_name, layout) => {
    const producible = producibleSymbols(compileLayout(layout));
    expect(KEYMAP_CHARACTERS.filter((c) => !producible.has(c))).toEqual([]);
  });

  it.each(romaks)(
    '%s reaches the digits by holding space, and the symbols by holding the right inner thumb',
    (_name, layout) => {
      const compiled = compileLayout(layout);
      const keys = (text: string) =>
        explain(compiled, text, OPTS).steps.map((s) => `${s.key}:${s.kind}`);
      expect(keys('7')).toEqual(['L0:hold_press', 'RTI:tap', 'L0:hold_release']);
      expect(keys('=')).toEqual(['R0:hold_press', 'RTM:tap', 'R0:hold_release']);
      expect(keys('{')).toEqual(['L0:hold_press', 'LTM:tap', 'L0:hold_release']);
      expect(keys('@')).toEqual(['R0:hold_press', 'LHP:tap', 'R0:hold_release']);
    },
  );
});

/**
 * Enthium carries a Shift of its own, as its author's keymap does: the outer bottom pinkies press
 * it as a one-shot and hold it as a modifier, both index fingers hold it while keeping the letter
 * they tap, and the left middle key holds Control.
 */
describe('Enthium authored Shift', () => {
  const base = enthium.layers.find((layer) => layer.id === 'base')!.bindings;

  it('presses and holds Shift on the outer bottom pinkies', () => {
    for (const key of ['LBO', 'RBO'] as const) {
      expect(base[key], key).toEqual({
        kind: 'hold_tap',
        tap: { kind: 'sk', mod: 'LSHIFT' },
        hold: { kind: 'mod', mod: 'LSHIFT' },
      });
    }
  });

  it('holds Shift on both index fingers and Control on the left middle, keeping their letters', () => {
    for (const [key, letter, mod] of [
      ['LHI', 'a', 'LSHIFT'],
      ['LHM', 'e', 'LCTRL'],
      ['RHI', 'h', 'LSHIFT'],
    ] as const) {
      const binding = base[key];
      expect(binding?.kind, key).toBe('hold_tap');
      expect(binding?.kind === 'hold_tap' ? binding.hold : undefined, key).toEqual({
        kind: 'mod',
        mod,
      });
      expect(tapOf(binding), key).toEqual({ kind: 'kp', symbol: letter });
    }
  });

  it('types Q on LTP with either index finger holding Shift, and q with none held', () => {
    const compiled = compileLayout(enthium);
    const keyOf = (key: string) => compiled.keyIndex.get(key)!;
    const typedWith = (hold: string | null) => {
      const machine = new Machine(compiled);
      if (hold !== null) machine.perform({ type: 'hold_press', pos: keyOf(hold) });
      const symbols = machine.perform({ type: 'tap', pos: keyOf('LTP') })[0].symbols;
      if (hold !== null) machine.perform({ type: 'hold_release', pos: keyOf(hold) });
      return symbols;
    };
    expect(typedWith('LHI')).toBe('Q');
    expect(typedWith('RHI')).toBe('Q');
    expect(typedWith(null)).toBe('q');
  });

  it('types a capital A with the model case', () => {
    const compiled = compileLayout(enthium);
    const typed = explain(compiled, 'A', { caseMode: 'model', crossWord: 'reset' })
      .steps.map((step) => step.symbols)
      .join('');
    expect(typed).toBe('A');
  });
});

/**
 * Magic Sturdy's author gives the period a shifted twin of its own, `?`, on the key the period
 * rests on: the base-layer RBR key carries `.` and `?` as a pair, so the resolver types `?` with
 * the author's custom Shift and `.` stays `.`.
 */
describe('Magic Sturdy shifted period', () => {
  /** The period's shifted twin on the key the period rests on, on every layer that has it. */
  it.each(['base', 'sym', 'num'])('carries . and ? on the %s RBR key', (layerId) => {
    const layout = bundledLayout('magic-sturdy')!;
    const compiled = compileLayout(layout);
    const layer = compiled.layers.find((l) => l.id === layerId);
    expect(layer, layerId).toBeDefined();
    const pos = compiled.keyIndex.get('RBR');
    expect(pos, layerId).toBeDefined();
    expect(layer!.bindings[pos!], layerId).toEqual({ kind: 'kp', symbol: '.', shifted: '?' });
  });

  it('types ? with Shift and keeps . as . on the base RBR key', () => {
    const layout = bundledLayout('magic-sturdy')!;
    const base = layout.layers.find((layer) => layer.id === 'base')!.bindings;
    expect(base.RBR).toEqual({ kind: 'kp', symbol: '.', shifted: '?' });

    const compiled = compileLayout(layout);
    const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
    expect(
      explain(compiled, '?', OPTS)
        .steps.map((s) => s.symbols)
        .join(''),
    ).toBe('?');
    expect(
      explain(compiled, '.', OPTS)
        .steps.map((s) => s.symbols)
        .join(''),
    ).toBe('.');
  });

  /** The physical presses each layer reaches Shift with: the home-row Shift, and the layer hold. */
  const SHIFTS = { base: ['LHM'], sym: ['LHM', 'LHR'], num: ['LHM', 'RHI'] } as const;

  it.each(['base', 'sym', 'num'] as const)(
    'the Machine types ? on RBR with the %s Shift held',
    (layerId) => {
      const compiled = compileLayout(bundledLayout('magic-sturdy')!);
      const machine = new Machine(compiled);
      const pos = (id: string) => compiled.keyIndex.get(id)!;
      for (const key of SHIFTS[layerId]) machine.perform({ type: 'hold_press', pos: pos(key) });
      expect(machine.perform({ type: 'tap', pos: pos('RBR') })[0].symbols).toBe('?');
    },
  );

  it.each(['base', 'sym', 'num'] as const)(
    'the Machine types . on RBR with no Shift on the %s',
    (layerId) => {
      const compiled = compileLayout(bundledLayout('magic-sturdy')!);
      const machine = new Machine(compiled);
      const pos = (id: string) => compiled.keyIndex.get(id)!;
      for (const key of SHIFTS[layerId].slice(1))
        machine.perform({ type: 'hold_press', pos: pos(key) });
      expect(machine.perform({ type: 'tap', pos: pos('RBR') })[0].symbols).toBe('.');
    },
  );
});

/**
 * The four Hands Down layouts hold a mark and its shifted twin on the same physical key, as the
 * author's keymaps do: the base-layer binding of each key is a `kp` carrying both halves. A pair
 * the analysis types with Shift must be authored on the key, not left to the host's locale.
 */
describe('Hands Down physical shift pairs', () => {
  /** A binding with its hold tap unwrapped, as a base-layer thumb holding a layer keeps its tap. */
  const typed = (b: Binding): Binding => (b.kind === 'hold_tap' ? b.tap : b);

  const PAIRS: readonly (readonly [string, string, string, string])[] = [
    ['Hands Down Neu', 'RTC', '#', '$'],
    ['Hands Down Neu', 'RTI', '.', ':'],
    ['Hands Down Neu', 'RTM', "'", '"'],
    ['Hands Down Neu', 'RTR', '/', '*'],
    ['Hands Down Neu', 'RHC', ',', ';'],
    ['Hands Down Neu', 'RBC', '-', '+'],
    ['Hands Down Gold', 'RTC', '#', '$'],
    ['Hands Down Gold', 'RTI', '.', ':'],
    ['Hands Down Gold', 'RTM', '/', '*'],
    ['Hands Down Gold', 'RTR', '"', '<'],
    ['Hands Down Gold', 'RTP', "'", '>'],
    ['Hands Down Gold', 'RHC', ',', ';'],
    ['Hands Down Gold', 'RBC', '-', '+'],
    ['Hands Down Promethium', 'RTC', '#', '$'],
    ['Hands Down Promethium', 'RTI', '.', ':'],
    ['Hands Down Promethium', 'RTM', '/', '*'],
    ['Hands Down Promethium', 'RTR', '"', '<'],
    ['Hands Down Promethium', 'RTP', "'", '>'],
    ['Hands Down Promethium', 'RHC', ',', ';'],
    ['Hands Down Promethium', 'RBC', '-', '+'],
    ['Hands Down Vibranium', 'RTC', '#', '$'],
    ['Hands Down Vibranium', 'RTI', '.', ':'],
    ['Hands Down Vibranium', 'RTM', '/', '*'],
    ['Hands Down Vibranium', 'RTR', '"', '<'],
    ['Hands Down Vibranium', 'RTP', "'", '>'],
    ['Hands Down Vibranium', 'RHC', ',', ';'],
    ['Hands Down Vibranium', 'RBC', '-', '+'],
  ];

  it.each(PAIRS)('%s holds %s and %s together on %s', (_name, key, symbol, shifted) => {
    const layout = BUNDLED_LAYOUTS.find((l) => l.name === _name);
    expect(layout, _name).toBeDefined();
    const binding = typed(layout!.layers[0].bindings[key]);
    expect(binding).toMatchObject({ kind: 'kp', symbol, shifted });
  });

  /**
   * The pairs above are what the binding says. These are what the keyboard types: with a Shift
   * held, Neu's apostrophe key produces a double quote instead of the shared firmware's `>`.
   */
  describe('types them at the press', () => {
    const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
    const layout = (id: string) => {
      const found = BUNDLED_LAYOUTS.find((l) => l.id === id);
      if (!found) throw new Error(`no bundled layout ${id}`);
      return compileLayout(found);
    };

    it('types Neu’s double quote with its apostrophe key', () => {
      const compiled = layout('hands-down-neu');
      const steps = explain(compiled, '"', OPTS).steps;
      expect(steps.find((s) => s.symbols === '"')?.key).toBe('RTM');
    });
  });
});

describe('Hands Down physical shifts', () => {
  // The pair, then the key that holds it: base on tap, shifted with a physical home-row Shift.
  const neuPairs: [string, string, string][] = [
    ['RTC', '#', '$'],
    ['RTI', '.', ':'],
    ['RTM', "'", '"'],
    ['RTR', '/', '*'],
    ['RHC', ',', ';'],
    ['RBC', '-', '+'],
  ];
  const siblingPairs: [string, string, string][] = [
    ['RTC', '#', '$'],
    ['RTI', '.', ':'],
    ['RTM', '/', '*'],
    ['RTR', '"', '<'],
    ['RTP', "'", '>'],
    ['RHC', ',', ';'],
    ['RBC', '-', '+'],
  ];
  const cases: [string, [string, string, string][]][] = [
    ['hands-down-neu', neuPairs],
    ['hands-down-gold', siblingPairs],
    ['hands-down-promethium', siblingPairs],
    ['hands-down-vibranium', siblingPairs],
  ];

  function machineFor(layout: Layout) {
    const compiled = compileLayout(layout);
    const m = new Machine(compiled);
    const pos = (id: string) => compiled.keyIndex.get(id)!;
    const tap = (id: string) => m.perform({ type: 'tap', pos: pos(id) })[0];
    const hold = (id: string) => m.perform({ type: 'hold_press', pos: pos(id) })[0];
    return { compiled, m, pos, tap, hold };
  }

  for (const [layoutId, pairs] of cases) {
    it(`${layoutId} types each pair base and shifted`, () => {
      const layout = bundledLayout(layoutId)!;
      for (const [key, base, shifted] of pairs) {
        // Fresh machine per press: unshifted tap.
        expect(machineFor(layout).tap(key).symbols).toBe(base);
        // Fresh machine per press: each physical home-row modifier, both LSHIFT.
        for (const mod of ['LHI', 'RHI']) {
          const { hold, tap } = machineFor(layout);
          hold(mod);
          expect(tap(key).symbols).toBe(shifted);
        }
      }
    });
  }
});

/**
 * The author's layers carry the family's Shift pairs on their own keys, as the current firmware
 * draws them: with a physical Shift held, a mark on Numbers types its shifted twin — `/` as `*`,
 * `-` as `+`, `,` as `;`, `.` as `:` — and the thumb of the other hand stays free while the left
 * thumb holds Numbers. On Symbols, `/` and `-` are the firmware's keypad keys KC_PSLS and KC_PMNS:
 * Shift does not shift them, and they type themselves with or without a Shift held.
 */
describe('Hands Down layer shifts', () => {
  const ids = [
    'hands-down-neu',
    'hands-down-gold',
    'hands-down-promethium',
    'hands-down-vibranium',
  ];

  function machineFor(layout: Layout) {
    const compiled = compileLayout(layout);
    const m = new Machine(compiled);
    const pos = (id: string) => compiled.keyIndex.get(id)!;
    const tap = (id: string) => m.perform({ type: 'tap', pos: pos(id) })[0];
    const hold = (id: string) => m.perform({ type: 'hold_press', pos: pos(id) })[0];
    return { compiled, m, pos, tap, hold };
  }

  it.each(ids)('%s types keypad punctuation on its Symbols layer', (id) => {
    const layout = bundledLayout(id)!;
    // The author's firmware draws these two keys as the keypad's KC_PSLS and KC_PMNS, which have no
    // shifted twin: `/` stays `/` and `-` stays `-`, with a Shift held or not.
    for (const [key, symbol] of [
      ['RHC', '/'],
      ['RHI', '='],
      ['RHM', '*'],
      ['RHR', '+'],
      ['RHP', '-'],
    ] as const) {
      // Fresh machine per press: Symbols held on the right inner thumb, no Shift.
      const plain = machineFor(layout);
      plain.hold('R0');
      expect(plain.tap(key).symbols).toBe(symbol);
      // Fresh machine per press: Shift first, as the home-row mods live on the base layer only, and
      // holding LHI after the layer would press the layer's binding there instead of Shift.
      const { hold, tap } = machineFor(layout);
      hold('LHI');
      hold('R0');
      expect(tap(key).symbols).toBe(symbol);
    }
  });

  it.each(ids)('%s types the shifted pairs of its Numbers layer with a Shift held', (id) => {
    const { hold, tap } = machineFor(bundledLayout(id)!);
    // Shift first: the home-row mods live on the base layer only, and holding LHI after the layer
    // would press the layer's binding there instead of Shift.
    hold('LHI');
    hold('L1'); // Numbers, held on the Backspace thumb
    // RTC is `/` and RTP is `-` on the top row; RBC is `,`; R1 is `.` on the right outer thumb.
    expect(tap('RTC').symbols).toBe('*');
    expect(tap('RTP').symbols).toBe('+');
    expect(tap('RBC').symbols).toBe(';');
    expect(tap('R1').symbols).toBe(':');
  });

  it.each(ids)('%s leaves the right thumb free while its left thumb holds Numbers', (id) => {
    const { hold, tap } = machineFor(bundledLayout(id)!);
    hold('L1');
    // The hand of the held thumb is the one blocked; the other hand's thumb is not.
    expect(tap('R1').symbols).toBe('.');
  });

  it.each(ids)('%s types the regular Numbers keys without Shift', (id) => {
    const { hold, tap } = machineFor(bundledLayout(id)!);
    hold('L1');
    for (const [key, symbol] of [
      ['RTC', '/'],
      ['RTP', '-'],
      ['RBC', ','],
      ['R1', '.'],
    ]) {
      expect(tap(key).symbols).toBe(symbol);
    }
  });

  it('Neu types regular Numbers pairs using its comma hold', () => {
    for (const [key, plain, shifted] of [
      ['RTC', '/', '*'],
      ['RTP', '-', '+'],
      ['RBC', ',', ';'],
      ['R1', '.', ':'],
    ]) {
      const normal = machineFor(bundledLayout('hands-down-neu')!);
      normal.hold('RHC');
      expect(normal.tap(key).symbols).toBe(plain);
      const modified = machineFor(bundledLayout('hands-down-neu')!);
      modified.hold('LHI');
      modified.hold('RHC');
      expect(modified.tap(key).symbols).toBe(shifted);
    }
  });

  // The siblings carry a Numpad, held on LHC: its keypad punctuation has no shifted twin, so a
  // Shift held before the layer leaves every one of the four keys typing itself.
  it.each(['hands-down-gold', 'hands-down-promethium', 'hands-down-vibranium'])(
    '%s keeps keypad punctuation unchanged on Numpad',
    (id) => {
      const layout = bundledLayout(id)!;
      for (const [key, symbol] of [
        ['RTC', '/'],
        ['RTP', '-'],
        ['RBC', ','],
        ['R1', '.'],
        ['RTI', '7'],
        ['RTM', '8'],
        ['RTR', '9'],
        ['RHI', '4'],
        ['RHM', '5'],
        ['RHR', '6'],
        ['RBI', '1'],
        ['RBM', '2'],
        ['RBR', '3'],
      ] as const) {
        // Fresh machine per press: Numpad held on LHC, no Shift.
        const plain = machineFor(layout);
        plain.hold('LHC');
        expect(plain.tap(key).symbols).toBe(symbol);
        // Fresh machine per press: LHI held before LHC, as the home-row mods live on the base
        // layer only, and holding LHI after the layer would press the layer's binding there.
        const { hold, tap } = machineFor(layout);
        hold('LHI');
        hold('LHC');
        expect(tap(key).symbols).toBe(symbol);
      }
    },
  );
});

/**
 * Romak 34 as its author writes it up (rafaelromao.github.io/romak, `docs/index.md`): Alpha 1, a
 * second alpha layer for the accents, `qu` and `ç`, and the Ç extension, a one-shot layer for the key
 * after `ç`; Repeat, space, Alpha 2 and a one-shot Shift on the thumbs; and `áé = à` among the combos
 * of Alpha 2. Its Numbers and Symbols are Magic Romak's (the owner's decision, 2026-11-10), held on
 * space and the Alpha 2 thumb, with their combos.
 */
describe('Romak 34', () => {
  const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
  const geometry = getGeometryPreset('3x5+2');
  const compiled = compileLayout(romak);
  const what = (b: Binding | undefined): string => {
    if (!b) return '·';
    switch (b.kind) {
      case 'kp':
        return b.symbol === ' ' ? '␣' : (b.symbol ?? '·');
      case 'macro':
        return b.symbols ?? '·';
      case 'key_repeat':
        return '⟲';
      case 'sl':
        return `sl:${b.layer}`;
      case 'sk':
        return `sk:${b.mod}`;
      case 'hold_tap':
        return `${what(b.tap)}↓${b.hold.kind === 'mo' ? b.hold.layer : b.hold.kind}`;
      case 'lt':
        return `${what(b.tap)}↓${b.layer}`;
      default:
        return b.kind;
    }
  };
  /** A layer as the write-up draws it: three rows across both hands, then the thumbs. */
  const drawn = (id: string) => {
    const bindings = romak.layers.find((l) => l.id === id)?.bindings ?? {};
    return [...geometry.textRows, geometry.textThumbs].map((row) =>
      row.map((key) => what(bindings[key])).join(' '),
    );
  };
  const keys = (text: string, extra: Partial<Parameters<typeof explain>[2]> = {}) =>
    explain(compiled, text, { ...OPTS, ...extra })
      .steps.filter((s) => s.kind !== 'hold_release')
      .map((s) => s.key);

  it('draws Alpha 1 as the write-up does, with its four thumbs, space and Alpha 2 holding Numbers and Symbols', () => {
    expect(drawn('alpha1')).toEqual([
      'q b m g k x l o u ;',
      'd n s t w z r a e i',
      'y f c p v j h , . /',
      '⟲ ␣↓num sl:alpha2↓sym sk:LSHIFT',
    ]);
    expect(romak.keys).toEqual({ space: 'L0', shift: { key: 'R1', kind: 'sk' } });
  });

  it('draws Alpha 2 as the write-up does: the accents, qu and ç, and its thumbs', () => {
    expect(drawn('alpha2')).toEqual([
      '· · qu · · · ô ó ú ·',
      '· · · · · · ã á é í',
      '· · ç · · · õ â ê ·',
      "' _ _ '",
    ]);
  });

  it('draws the Ç extension on four keys, which typing ç leaves on for the next key', () => {
    expect(drawn('ccedil')).toEqual([
      '· · · · · · · · · ·',
      '· · · ão · · ã · · ·',
      '· · · ões · · õ · · ·',
      '· · · ·',
    ]);
    expect(romak.layers.find((l) => l.id === 'alpha2')?.bindings.LBM).toEqual({
      kind: 'macro',
      symbols: 'ç',
      then: [{ kind: 'sl', layer: 'ccedil' }],
    });
  });

  it("draws Magic Romak's Numbers key for key, the keys Romak's board adds left unset", () => {
    expect(drawn('num')).toEqual([
      '· \\ { } · · 7 8 9 ·',
      ', & ( ) · · 4 5 6 .',
      '· | [ ] · · 1 2 3 ·',
      '· · ␣↓sym 0',
    ]);
  });

  it("draws Magic Romak's Symbols key for key, the keys Romak's board adds left unset", () => {
    expect(drawn('sym')).toEqual([
      "· ~ # ' · · % = : ·",
      '@ ^ $ " · · ? - + _',
      '· < > ` · · ! / * ·',
      '· ␣↓num · ·',
    ]);
  });

  it("is its letters, Magic Romak's Numbers and Symbols and their typing combos: no Accents, no command combo", () => {
    expect(romak.layers.map((l) => l.id)).toEqual(['alpha1', 'alpha2', 'ccedil', 'num', 'sym']);
    expect(romak.combos?.map((c) => [c.id, c.keys.join(' '), c.layers?.join(','), c.role])).toEqual(
      [
        ['à', 'RHM RHR', 'alpha2', undefined],
        ['ordinal', 'RHI RHM RHR', 'num', undefined],
        ['degree', 'RBI RBM RBR', 'num', undefined],
        ['euro', 'RTI RTM RTR', 'sym', undefined],
      ],
    );
    expect(romak.conditionalLayers ?? []).toEqual([]);
  });

  it('types º, ª, ° and € by the combos of Numbers and Symbols, which leave the keys they do not set transparent', () => {
    expect(keys('º')).toEqual(['L0', 'combo:ordinal']);
    // `ª` is the same chord held.
    expect(keys('ª')).toEqual(['L0', 'combo:ordinal']);
    expect(explain(compiled, 'ª', OPTS).steps.find((s) => s.key === 'combo:ordinal')?.symbols).toBe(
      'ª',
    );
    expect(keys('°')).toEqual(['L0', 'combo:degree']);
    expect(keys('€')).toEqual(['R0', 'combo:euro']);
    for (const id of ['num', 'sym']) {
      expect(romak.layers.find((l) => l.id === id)?.bindings['*']).toEqual({ kind: 'trans' });
    }
  });

  it('is Special, by the macros of its second alpha layer', () => {
    expect(layoutCategory(romak)).toBe('special');
    expect(romak).toMatchObject({ id: 'romak', name: 'Romak' });
  });

  it("types ' and _ on Alpha 2's thumbs, not on Symbols", () => {
    expect(keys("'")).toEqual(['R0', 'L1']);
    expect(keys('_')).toEqual(['R0', 'L0']);
  });

  it('types an accent with Alpha 2 for the next key, and ação with ç and the ão macro', () => {
    expect(keys('é')).toEqual(['R0', 'RHR']);
    expect(keys('ação')).toEqual(['RHM', 'R0', 'LBM', 'LHI']);
    expect(keys('ções')).toEqual(['R0', 'LBM', 'LBI']);
    expect(keys('não é')).toEqual(['LHR', 'R0', 'RHI', 'RTM', 'L0', 'R0', 'RHR']);
  });

  it('types à with the combo of á and é on Alpha 2, which Portuguese needs', () => {
    expect(keys('à')).toEqual(['R0', 'combo:à']);
    expect(layoutLanguageCoverage(compiled, 'pt')?.missingRequired).toEqual([]);
  });

  it('types qu with one press of Alpha 2, and a doubled letter with Repeat', () => {
    expect(keys('quando')).toEqual(['R0', 'LTM', 'RHM', 'LHR', 'LHP', 'RTM']);
    expect(keys('hello')).toEqual(['RBI', 'RHR', 'RTI', 'L1', 'RTM']);
  });

  it('types a capital with its one-shot Shift', () => {
    expect(keys('Ab', { caseMode: 'model' })).toEqual(['R1', 'RHM', 'LTR']);
  });
});

/**
 * The small-board layouts lean on more than their letter blocks: chords, adaptive and repeat keys, a
 * second letter layer. A chord on the wrong keys, or an adaptive key that never fires, still types the
 * alphabet, so these hold each to what its source says.
 */
describe('small-board layouts', () => {
  const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
  const layout = (id: string) => {
    const found = BUNDLED_LAYOUTS.find((l) => l.id === id);
    if (!found) throw new Error(`no bundled layout ${id}`);
    return found;
  };
  it('Cem holds authored Shift', () => {
    const bindings = layout('caksoylar').layers[0].bindings;
    // LHI and RHI hold LSHIFT and keep their taps: t on the left, n on the right.
    for (const [key, tap] of [
      ['LHI', 't'],
      ['RHI', 'n'],
    ] as const) {
      const binding = bindings[key];
      expect(binding?.kind).toBe('hold_tap');
      if (binding?.kind !== 'hold_tap') continue;
      expect(binding.hold).toEqual({ kind: 'mod', mod: 'LSHIFT' });
      expect(binding.tap).toEqual({ kind: 'kp', symbol: tap });
    }
    // The right outer thumb holds LSHIFT with no tap of its own.
    expect(bindings.R1).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'none' },
      hold: { kind: 'mod', mod: 'LSHIFT' },
    });
    // Shift on those keys makes '?' and '"' producible.
    const producible = producibleSymbols(compileLayout(layout('caksoylar')));
    expect(producible.has('?')).toBe(true);
    expect(producible.has('"')).toBe(true);
  });

  it('Finch holds authored modifiers', () => {
    const bindings = layout('finch').layers[0].bindings;
    // The author's home-row modifiers, held on each key with its tap preserved: left LSHIFT,
    // LCTRL, LALT, LGUI from the pinky in, mirrored right, the right Shift normalized to LSHIFT.
    for (const [key, mod, tap] of [
      ['LHP', 'LSHIFT', 'c'],
      ['LHR', 'LCTRL', 'r'],
      ['LHM', 'LALT', 's'],
      ['LHI', 'LGUI', 't'],
      ['RHP', 'LSHIFT', 'u'],
      ['RHR', 'LCTRL', 'i'],
      ['RHM', 'LALT', 'a'],
      ['RHI', 'LGUI', 'n'],
    ] as const) {
      const binding = bindings[key];
      expect(binding?.kind, key).toBe('hold_tap');
      if (binding?.kind !== 'hold_tap') continue;
      expect(binding.hold, key).toEqual({ kind: 'mod', mod });
      expect(binding.tap, key).toEqual({ kind: 'kp', symbol: tap });
    }
    // The author's Shift combos: one-shot LSHIFT on each hand's inner home pair, unrestricted by
    // layer.
    const combos = layout('finch').combos ?? [];
    for (const keys of [
      ['LHR', 'LHM'],
      ['RHM', 'RHR'],
    ] as const) {
      const combo = combos.find(
        (c) => c.keys.length === 2 && keys.every((k) => c.keys.includes(k)),
      );
      expect(combo, keys.join('+')).toBeDefined();
      expect(combo?.binding, keys.join('+')).toEqual({ kind: 'sk', mod: 'LSHIFT' });
      expect(combo?.layers, keys.join('+')).toBeUndefined();
    }
    // Shift on those keys makes '?' and '"' producible.
    const producible = producibleSymbols(compileLayout(layout('finch')));
    expect(producible.has('?')).toBe(true);
    expect(producible.has('"')).toBe(true);
  });

  // A thumb that also holds a layer still types its letter when tapped.
  const keyOf = (id: string, symbol: string) =>
    Object.entries(layout(id).layers[0].bindings).find(([, b]) => {
      const tap = b.kind === 'hold_tap' ? b.tap : b;
      return tap.kind === 'kp' && tap.symbol === symbol;
    })?.[0];

  it('puts each chord on the keys its source names', () => {
    // The layout's own chords for letters, not those of its author's for symbols.
    const letters = (b: Binding) =>
      (b.kind === 'kp' && /^[a-z]$/.test(b.symbol ?? '')) ||
      (b.kind === 'macro' && /^[a-z]+$/.test(b.symbols ?? ''));
    const chords = (id: string) =>
      Object.fromEntries(
        (layout(id).combos ?? [])
          .filter((c) => letters(c.binding))
          .map((c) => [
            c.id,
            c.keys.map((k) => {
              const b = tapOf(layout(id).layers[0].bindings[k]);
              return b?.kind === 'kp' ? b.symbol : k;
            }),
          ]),
      );
    expect(chords('hands-down-gold')).toEqual({ q: ['g', 'p'], z: ['s', 'd'] });
    expect(chords('t-34')).toEqual({ q: ['j', 'c'], qu: ['c', 'y'], z: ['y', 'f'] });
    expect(chords('finch')).toEqual({
      qu: ['w', 'y'],
      v: ['l', 'y'],
      z: ['x', 'g'],
      j: ['d', 'g'],
    });
    expect(chords('caksoylar')).toEqual({
      q: ['w', 'f'],
      j: ['f', 'p'],
      v: ['c', 'd'],
      z: ['x', 'c'],
    });
  });

  it('puts the thumb letter on a thumb', () => {
    expect(keyOf('hands-down-gold', 't')).toBe('L0');
    expect(keyOf('rsthd', 'e')).toBe('L0');
    expect(keyOf('t-34', 'e')).toBe('R0');
    expect(keyOf('enthium', 'r')).toBe('R0');
    expect(keyOf('nordrassil', 't')).toBe('R1');
    expect(keyOf('finch', 'e')).toBe('R0');
  });

  it('types with the adaptive key where Magic Sturdy rules say', () => {
    const compiled = compileLayout(layout('magic-sturdy'));
    const adaptive = Object.entries(layout('magic-sturdy').layers[0].bindings).find(
      ([, b]) => b.kind === 'adaptive',
    )?.[0];
    // After a space the adaptive key types "the" in one press.
    expect(explain(compiled, 'in the', OPTS).steps.map((s) => s.key)).toContain(adaptive);
    // The doubled `o` is the repeat key's.
    expect(explain(compiled, 'look', OPTS).steps.map((s) => s.key)).toContain('R0');
  });

  it('types Uno’s adaptive keys as its page says', () => {
    const compiled = compileLayout(layout('uno'));
    const keys = (text: string) => explain(compiled, text, OPTS).steps.map((s) => s.key);
    // `hm` is h at the start of a word and after t, m after a vowel; `on` is o, then n after a vowel.
    expect(keys('the')).toEqual(['RHI', 'LHR', 'LHI']);
    expect(keys('em')).toEqual(['LHI', 'LHR']);
    expect(keys('on')).toEqual(['LHM', 'LHM']);
  });

  it('reaches the Piano’s second letter layer with a one-shot', () => {
    const compiled = compileLayout(layout('ben-vallack-piano'));
    const steps = explain(compiled, 'v', OPTS).steps.map((s) => `${s.key}:${s.kind}`);
    expect(steps[0]).toBe('R1:tap');
    expect(steps.at(-1)).toBe('LTR:tap');
  });
});

/**
 * Engram's board has eleven columns and a 34-key split ten. On the author's keyboard
 * (github.com/binarybottle/engram-2021, `engram.json`, and the Layouts Doc's §15.7.5) each finger
 * types the keys below, the inner columns (`' " , . - ?`) with the index fingers; `z` and `q` sit in
 * the eleventh column, past the right pinky, which the split lacks, so they are on thumbs. Every
 * other letter keeps its finger: with the inner column dropped the right index shared `h` and `t`,
 * and the middle, ring and pinky fingers each typed the letters of the finger beside them.
 */
describe('Engram', () => {
  const layout = bundledLayout('engram')!;
  const base = layout.layers[0].bindings;
  const geometry = getGeometryPreset('3x5+2');
  const fingers = new Map(geometry.keys.map((k) => [k.id, k.finger]));

  it("types each letter but z and q, and its marks, with its author's finger", () => {
    const byFinger: Record<string, string> = {};
    for (const [key, b] of Object.entries(base)) {
      const tap = tapOf(b);
      const finger = fingers.get(key) ?? '';
      if (finger.endsWith('T') || tap?.kind !== 'kp' || !tap.symbol) continue;
      byFinger[finger] = [...((byFinger[finger] ?? '') + tap.symbol)].sort().join('');
    }
    expect(byFinger).toEqual({
      LP: 'bcg',
      LR: 'ixy',
      LM: 'ejo',
      LI: "',-aku",
      RI: '".?hlr',
      RM: 'dmt',
      RR: 'fsw',
      RP: 'npv',
    });
  });

  it("puts each key where the author's rows have it", () => {
    const tapped = (id: string) => {
      const tap = tapOf(base[id]);
      return tap?.kind === 'kp' && tap.symbol ? tap.symbol : '·';
    };
    expect(geometry.textRows.map((row) => row.map(tapped).join(' '))).toEqual([
      'b y o u \' " l d w v',
      'c i e a , . h t s n',
      'g x j k - ? r m f p',
    ]);
  });

  it('puts q and z on the thumbs beside space', () => {
    expect(base.L1).toEqual({ kind: 'kp', symbol: ' ' });
    expect(tapOf(base.L0)).toEqual({ kind: 'kp', symbol: 'q' });
    expect(tapOf(base.R0)).toEqual({ kind: 'kp', symbol: 'z' });
    expect(layoutCategory(layout)).toBe('thumb_alpha');
  });
});

/**
 * A layout written in code is its author's design: the letters and marks its author places on the
 * base layer, and its author's thumbs, or a space key where its author leaves the thumbs to a space
 * bar. It has no layer, combo or key its author does not have.
 */
describe('layouts as their authors designed them', () => {
  const written = new Map([...CLASSIC_DEFS, ...SMALL_DEFS].map((d) => [d.id, d] as const));
  const alone = BUNDLED_LAYOUTS.filter((l) => l.layers.length === 1 && written.has(l.id ?? ''));
  const thumbKeys = (layout: (typeof BUNDLED_LAYOUTS)[number]) =>
    Object.keys(layout.layers[0].bindings).filter((k) => /^[LR]\d$/.test(k));
  const typed = (b: Binding | undefined) => (b?.kind === 'hold_tap' ? b.tap : b);

  // The layouts this names that are written in code: one a change proposed in the app made a
  // document is its file, no longer a definition to hold to this, and leaves the list as it is.
  const inCode = (ids: string[]) => ids.filter((id) => written.has(id)).sort();

  it('are every layout of the Library whose author defines no layer past its letters', () => {
    expect(alone.map((l) => l.id).sort()).toEqual(
      inCode([
        'aptmak',
        'aptv3',
        'bird',
        'bird-30',
        'canary',
        'colemak',
        'colemak-dh',
        'dusk',
        'dvorak',
        'engram',
        'focal',
        'gallium',
        'graphite',
        'nerps',
        'night',
        'nordrassil',
        'qwerty',
        'recurva',
        'snth',
        'sturdy',
        'sunlight',
        'uno',
      ]),
    );
    // Only their adaptive keys make these layouts Special.
    expect(
      alone
        .filter((l) => layoutCategory(l) === 'special')
        .map((l) => l.id)
        .sort(),
    ).toEqual(inCode(['nordrassil', 'uno']));
  });

  it.each(alone.map((l) => [l.id ?? l.name, l] as const))(
    '%s is its definition, with no layer, combo or Repeat key besides',
    (id, layout) => {
      const def = written.get(id);
      if (!def) throw new Error(`no definition for ${id}`);
      expect(layout).toEqual({ ...classicLayout(def), languages: [...(def.languages ?? ['en'])] });
      expect(layout.combos ?? []).toEqual([]);
      expect(layout.conditionalLayers ?? []).toEqual([]);
      expect(Object.values(layout.layers[0].bindings).some((b) => b.kind === 'key_repeat')).toBe(
        false,
      );
    },
  );

  it('put space on the outer left thumb where the author leaves the thumbs to a space bar', () => {
    for (const id of [
      'qwerty',
      'dvorak',
      'colemak',
      'colemak-dh',
      'graphite',
      'gallium',
      'canary',
      'nerps',
      'recurva',
      'focal',
      'bird-30',
    ]) {
      const layout = bundledLayout(id) as (typeof BUNDLED_LAYOUTS)[number];
      expect([id, thumbKeys(layout)]).toEqual([id, ['L1']]);
      expect(layout.layers[0].bindings.L1).toEqual({ kind: 'kp', symbol: ' ' });
    }
  });

  it('gives APTv3 the thumbs its board draws, space on the left outer one', () => {
    const aptv3 = bundledLayout('aptv3')!;
    expect(thumbKeys(aptv3)).toEqual(['L2']);
    expect(aptv3.layers[0].bindings.L2).toEqual({ kind: 'kp', symbol: ' ' });
  });

  it('puts APTv3 on its 3x6+3 board, its home row where the geometry draws it', () => {
    const aptv3 = bundledLayout('aptv3')!;
    expect(aptv3.geometry).toEqual({ preset: '3x6+3' });
    expect(aptv3.layers).toHaveLength(1);
    // The home row in the order its geometry lays it out: the outer column empty, then r s t h k
    // on the left hand and j n e a i ; on the right.
    const symbol = (id: string) => {
      const b = typed(aptv3.layers[0].bindings[id]);
      return b?.kind === 'kp' ? b.symbol : '·';
    };
    expect(getGeometryPreset('3x6+3').textRows[1].map(symbol)).toEqual([
      '·',
      'r',
      's',
      't',
      'h',
      'k',
      'j',
      'n',
      'e',
      'a',
      'i',
      ';',
    ]);
  });

  it('puts APTv3 on its top row where the geometry draws it, its last key empty', () => {
    const aptv3 = bundledLayout('aptv3')!;
    const symbol = (id: string) => {
      const b = typed(aptv3.layers[0].bindings[id]);
      return b?.kind === 'kp' ? b.symbol : '·';
    };
    expect(getGeometryPreset('3x6+3').textRows[0].map(symbol)).toEqual([
      '·',
      'w',
      'g',
      'd',
      'f',
      'b',
      'q',
      'l',
      'u',
      'o',
      'y',
      '·',
    ]);
  });

  it('gives Sturdy the thumb its board draws, space on the left outer one', () => {
    const sturdy = bundledLayout('sturdy')!;
    expect(thumbKeys(sturdy)).toEqual(['L2']);
    expect(sturdy.layers[0].bindings.L2).toEqual({ kind: 'kp', symbol: ' ' });
  });

  it('puts Sturdy on its 3x6+3 board, its rows where the geometry draws them', () => {
    const sturdy = bundledLayout('sturdy')!;
    expect(sturdy.geometry).toEqual({ preset: '3x6+3' });
    expect(sturdy.layers).toHaveLength(1);
    // Each row in the order its geometry lays it out, the outer column empty on all three, and
    // the outermost key of the top and bottom rows empty too.
    const symbol = (id: string) => {
      const b = typed(sturdy.layers[0].bindings[id]);
      return b?.kind === 'kp' ? b.symbol : '·';
    };
    expect(getGeometryPreset('3x6+3').textRows.map((row) => row.map(symbol))).toEqual([
      ['·', 'v', 'm', 'l', 'c', 'p', 'x', 'f', 'o', 'u', 'j', '·'],
      ['·', 's', 't', 'r', 'd', 'y', '.', 'n', 'a', 'e', 'i', '-'],
      ['·', 'z', 'k', 'q', 'g', 'w', 'b', 'h', "'", ';', ',', '·'],
    ]);
  });

  it("have the letters and marks their authors' sources draw, a key their source leaves empty empty", () => {
    const COLUMNS = ['P', 'R', 'M', 'I', 'C'];
    const rowOf = (layout: (typeof BUNDLED_LAYOUTS)[number], r: 'T' | 'H' | 'B') =>
      [...COLUMNS.map((c) => `L${r}${c}`), ...[...COLUMNS].reverse().map((c) => `R${r}${c}`)]
        .map((k) => {
          const b = typed(layout.layers[0].bindings[k]);
          return b?.kind === 'kp' ? b.symbol : '·';
        })
        .join(' ');
    const SOURCES: Record<string, [string, string, string]> = {
      // The author's firmware (nu-config.h): its top row carries `# . ' / j`, not the site's `q " '`.
      'hands-down-neu': ["w f m p v # . ' / j", 'r s n t b , a e i h', 'x c l d g - u o y k'],
      // The grid on the author's site.
      night: ['b f l k q p g o u .', 'n s h t m y c a e i', "x v j d z ' w / ; ,"],
      // The author's own page: its last key is free, and holds `_`.
      dusk: ["x f d p q j ' o u .", 'n s t c y m h a e i', 'b v k g w z l _ / ,'],
      // Its ortho form: `'` is the right pinky key of the top row, and there is no `;`.
      canary: ["w l y p b z f o u '", 'c r s t g m n e i a', 'q j v d k x h / , .'],
      // The column-staggered linked post's rows.
      nerps: ['x l d p g z k o u ;', 'n r t s w y h e i a', "q j m c v b f ' , ."],
      // Its README draws no `q` or `z`: they are on the inner bottom keys, as cmini has them, and the
      // pinky bottom keys carry the marks `;` and `/`.
      aptmak: ["v w f p b j l u y '", 'r s t h k x n a i o', '; c g d q z m , . /'],
    };
    for (const [id, rows] of Object.entries(SOURCES)) {
      const layout = bundledLayout(id) as (typeof BUNDLED_LAYOUTS)[number];
      expect([id, ...(['T', 'H', 'B'] as const).map((r) => rowOf(layout, r))]).toEqual([
        id,
        ...rows,
      ]);
    }
  });

  it('gives Neu the thumbs its firmware draws, holding Numbers, Shift and Symbols, and Aptmak its e', () => {
    const neu = bundledLayout('hands-down-neu')!;
    const base = neu.layers[0].bindings;
    // Backspace holds Numbers and taps nothing, the Shift thumb holds Shift and taps nothing,
    // space holds Symbols and keeps its tap, Enter taps nothing; z and j are no longer thumbs.
    expect(thumbKeys(neu).sort()).toEqual(['L0', 'L1', 'R0', 'R1']);
    expect([base.L1, base.L0, base.R0, base.R1]).toEqual([
      { kind: 'hold_tap', tap: { kind: 'none' }, hold: { kind: 'mo', layer: 'num' } },
      { kind: 'hold_tap', tap: { kind: 'none' }, hold: { kind: 'mod', mod: 'LSHIFT' } },
      { kind: 'hold_tap', tap: { kind: 'kp', symbol: ' ' }, hold: { kind: 'mo', layer: 'sym' } },
      { kind: 'trans' },
    ]);
    expect(neu.keys.shift).toEqual({ key: 'L0', kind: 'hold' });
    const aptmak = bundledLayout('aptmak')!;
    expect(thumbKeys(aptmak).sort()).toEqual(['L1', 'R0']);
    expect(typed(aptmak.layers[0].bindings.L1)).toEqual({ kind: 'kp', symbol: ' ' });
    expect(typed(aptmak.layers[0].bindings.R0)).toEqual({ kind: 'kp', symbol: 'e' });
  });

  it('has the Neu firmware top row its author draws on the keyboard', () => {
    const layout = bundledLayout('hands-down-neu')!;
    const topRow = ['LTP', 'LTR', 'LTM', 'LTI', 'LTC', 'RTC', 'RTI', 'RTM', 'RTR', 'RTP'].map((k) =>
      typed(layout.layers[0].bindings[k]),
    );
    expect(topRow.map((b) => (b?.kind === 'kp' ? b.symbol : undefined))).toEqual([
      'w',
      'f',
      'm',
      'p',
      'v',
      '#',
      '.',
      "'",
      '/',
      'j',
    ]);
  });

  it('has the Neu firmware layers and its q and z combos', () => {
    const layout = bundledLayout('hands-down-neu')!;
    expect(layout.layers.map((l) => l.id)).toEqual(['base', 'sym', 'num']);
    const chordOf = (keys: string) => {
      const combo = (layout.combos ?? []).find((c) => c.keys.join(' ') === keys);
      const b = combo ? typed(combo.binding) : undefined;
      return b?.kind === 'kp' ? b.symbol : undefined;
    };
    expect([chordOf('LTR LTI'), chordOf('LHR LHI')]).toEqual(['q', 'z']);
  });

  it('give Night and Dusk the thumbs their author draws: r left, space right, and Night its Shifts', () => {
    const night = bundledLayout('night')?.layers[0].bindings ?? {};
    const shift: Binding = {
      kind: 'hold_tap',
      tap: { kind: 'none' },
      hold: { kind: 'mod', mod: 'LSHIFT' },
    };
    expect([night.L1, night.L0, night.R0, night.R1]).toEqual([
      shift,
      { kind: 'kp', symbol: 'r' },
      { kind: 'kp', symbol: ' ' },
      shift,
    ]);
    expect(bundledLayout('night')?.keys.shift).toEqual({ key: 'R1', kind: 'hold' });
    const dusk = bundledLayout('dusk')?.layers[0].bindings ?? {};
    expect([dusk.L1, dusk.L0, dusk.R0, dusk.R1]).toEqual([
      undefined,
      { kind: 'kp', symbol: 'r' },
      { kind: 'kp', symbol: ' ' },
      undefined,
    ]);
  });

  it('keep the mark their author has where another layout would put a Repeat key', () => {
    const at = (id: string, key: string) => typed(bundledLayout(id)?.layers[0].bindings[key]);
    expect(at('hands-down-neu', 'RTC')).toEqual({ kind: 'kp', symbol: '#', shifted: '$' });
    expect(at('engram', 'RBC')).toEqual({ kind: 'kp', symbol: '?' });
    expect(at('sunlight', 'RBC')).toEqual({ kind: 'kp', symbol: '=' });
  });

  it('type a doubled letter by pressing its key twice, and an accent not at all', () => {
    const OPTS = { caseMode: 'fold', crossWord: 'reset' } as const;
    const compiled = compileLayout(bundledLayout('qwerty') as (typeof BUNDLED_LAYOUTS)[number]);
    const keys = (text: string) =>
      explain(compiled, text, OPTS)
        .steps.filter((s) => s.kind !== 'hold_release')
        .map((s) => s.key);
    expect(keys('book')).toEqual(['LBC', 'RTR', 'RTR', 'RHM']);
    expect(keys('é')).toEqual([]);
  });
});

/**
 * T-34's author holds Shift on two combos (`combos.def` of the treeman keymap): the left hand's
 * bottom row inner pair and the right hand's bottom row outer pair. The combo fires on every
 * layer, and its Shift makes the next key a capital.
 */
describe('T-34 shift combos', () => {
  it('hold LSHIFT on the author\u2019s two bottom-row combos, on every layer', () => {
    const t34 = bundledLayout('t-34')!;
    const compiled = compileLayout(t34);
    // Base-layer bottom row `, v g d b / l ( ) _` on the 3x5+2 geometry: the left inner two
    // (d, b) and the right outer two (/, l).
    for (const keys of [
      ['LBI', 'LBC'],
      ['RBC', 'RBI'],
    ] as const) {
      const combo = t34.combos?.find((c) => c.keys.join(' ') === keys.join(' '));
      expect(combo, keys.join(' ')).toBeDefined();
      expect(combo!.binding).toMatchObject({ kind: 'sk', mod: 'LSHIFT' });
      // No layer restriction: the combo fires on every layer.
      expect(combo!.layers).toBeUndefined();
    }
    // The capital the left combo's Shift gives: d under it is A. producibleSymbols enumerates
    // lowercase only, so the resolver is asked instead: the model case of `A` types through.
    expect(
      explain(compiled, 'A', { caseMode: 'model', crossWord: 'reset' })
        .steps.map((s) => s.symbols)
        .join(''),
    ).toBe('A');
  });
});
