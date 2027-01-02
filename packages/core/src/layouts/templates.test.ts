import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  adaptiveWithoutDefault,
  eighteenKeys,
  HOME_ROW_MODS,
  oneShotThumb,
} from '../fixtures/boards.js';
import { GEOMETRY_PRESET_IDS, getGeometryPreset } from '../geometry/presets.js';
import { layoutLanguageCoverage, producibleSymbols } from '../lang/coverage.js';
import { LANGUAGE_PROFILES } from '../lang/profiles.js';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { blockedThumbs, reachKeys } from '../sim/activators.js';
import { Machine } from '../sim/machine.js';
import { explain } from '../sim/resolver.js';
import { CLASSIC_DEFS, CLASSIC_LAYOUTS, classicLayout } from './classic.js';
import { BUNDLED_LAYOUTS, bundledLayout, SMALL_DEFS, SMALL_LAYOUTS } from './index.js';

import {
  ACCENTS,
  accentsCombo,
  accentsComboKeys,
  CORE_SPLIT_PAIRS,
  DEFAULT_LAYER_ID_LIST,
  DEFAULT_LAYER_IDS,
  defaultAccentMacros,
  defaultDeadKeys,
  defaultLayerSymbols,
  defaultLayers,
  EXTRAS_CONDITION,
  EXTRAS_ORDER,
  hasDefaultLayers,
  mirrorKeyId,
  NUMBERS_CORE,
  NUMBERS_OUTER,
  primeKeys,
  SYMBOL_PAIRS,
  SYMBOLS_CORE,
  SYMBOLS_OUTER,
  vowelsOnLeft,
  withHomeRowMods,
  withNewLayoutDefaults,
} from './templates.js';

describe("Bird's author keymap: its thumbs, its layers and its combos", () => {
  it('Bird authors thumbs', () => {
    const bird = bundledLayout('bird') as Layout;
    const base = bird.layers[0].bindings;
    expect(base.L1).toEqual({ kind: 'trans' });
    expect(base.L0).toEqual({ kind: 'kp', symbol: ' ' });
    expect(base.R0).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'none' },
      hold: { kind: 'mod', mod: 'LSHIFT' },
    });
    expect(base.R1).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'none' },
      hold: { kind: 'mo', layer: 'sym' },
    });
    expect(bird.keys.shift).toEqual({ key: 'R0', kind: 'hold' });
    // The held Shift on R0 types capitals.
    const shift = explain(compileLayout(bird), 'A', {
      caseMode: 'model',
      crossWord: 'reset',
    });
    expect(shift.steps.map((s) => s.symbols).join('')).toBe('A');
    const presses = shift.steps.filter((s) => s.kind !== 'hold_release');
    expect(presses.map((s) => s.key)).toContain('R0');
  });
  it('Bird authors Symbols', () => {
    const bird = bundledLayout('bird') as Layout;
    const sym = bird.layers.find((layer) => layer.id === 'sym');
    expect(sym?.bindings).toEqual({
      LTP: { kind: 'kp', symbol: '!' },
      LTR: { kind: 'kp', symbol: '@' },
      LTM: { kind: 'kp', symbol: '#' },
      LTI: { kind: 'kp', symbol: '$' },
      LHC: { kind: 'kp', symbol: '%' },
      RHC: { kind: 'kp', symbol: '^' },
      RTI: { kind: 'kp', symbol: '&' },
      RTM: { kind: 'kp', symbol: ';' },
      RTR: { kind: 'kp', symbol: ':' },
      RTP: { kind: 'kp', symbol: '?' },
      LHP: { kind: 'kp', symbol: '~' },
      LHR: { kind: 'kp', symbol: '=' },
      LHM: { kind: 'kp', symbol: '+' },
      LHI: { kind: 'kp', symbol: '*' },
      LBC: { kind: 'kp', symbol: '`' },
      RBC: { kind: 'kp', symbol: '\\' },
      LBR: { kind: 'kp', symbol: '_' },
      LBM: { kind: 'kp', symbol: '-' },
      LBI: { kind: 'kp', symbol: '/' },
      RBI: { kind: 'kp', symbol: '|' },
      RBM: { kind: 'kp', symbol: '<' },
      RBR: { kind: 'kp', symbol: '>' },
      L1: {
        kind: 'hold_tap',
        tap: { kind: 'none' },
        hold: { kind: 'mo', layer: 'num', requiresLayer: 'sym' },
      },
    });
    // Numbers is reachable only from Symbols: the base layer holds none of it.
    expect(bird.layers[0].bindings.L1).toEqual({ kind: 'trans' });
    expect(sym?.bindings.R0).toBeUndefined();
    expect(sym?.bindings.R1).toBeUndefined();
  });
  it('Bird authors bracket combos', () => {
    const bird = bundledLayout('bird') as Layout;
    const byPair = new Map((bird.combos ?? []).map((c) => [c.keys.join('+'), c]));
    const brackets: Array<[string, string]> = [
      ['LTR+LHR', '{'],
      ['RTR+RHR', '}'],
      ['LTM+LHM', '('],
      ['RTM+RHM', ')'],
      ['LTI+LHI', '['],
      ['RTI+RHI', ']'],
    ];
    for (const [pair, symbol] of brackets) {
      const combo = byPair.get(pair);
      expect(combo?.binding).toEqual({ kind: 'kp', symbol });
      expect(combo?.layers).toEqual(['base', 'sym', 'num']);
    }

    // The analysis types each chord in all three layers the combos span: in base, with Symbols held
    // on R1, and with Numbers held on Symbols' L1 while Symbols is held on R1.
    const compiled = compileLayout(bird);
    const sim = new Machine(compiled);
    const symLayer = compiled.layerIndex.get('sym')!;
    const numLayer = compiled.layerIndex.get('num')!;
    const r1 = compiled.keyIndex.get('R1')!;
    const l1 = compiled.keyIndex.get('L1')!;
    for (const [, symbol] of brackets) {
      const comboIdx = compiled.combos.findIndex(
        (cc) => cc.binding.kind === 'kp' && cc.binding.symbol === symbol,
      );
      expect(comboIdx).toBeGreaterThanOrEqual(0);
      // Base: the chord alone types its bracket.
      expect(sim.perform({ type: 'chord', combo: comboIdx })[0].symbols).toBe(symbol);
      // Symbols held on R1: the chord types it under the hold.
      sim.perform({ type: 'hold_press', pos: r1 });
      expect(sim.isLayerActive(symLayer)).toBe(true);
      expect(sim.perform({ type: 'chord', combo: comboIdx })[0].symbols).toBe(symbol);
      sim.perform({ type: 'hold_release', pos: r1 });
      // Numbers held on Symbols' L1 while Symbols is held on R1.
      sim.perform({ type: 'hold_press', pos: r1 });
      sim.perform({ type: 'hold_press', pos: l1 });
      expect(sim.isLayerActive(numLayer)).toBe(true);
      expect(sim.perform({ type: 'chord', combo: comboIdx })[0].symbols).toBe(symbol);
      sim.perform({ type: 'hold_release', pos: l1 });
      sim.perform({ type: 'hold_release', pos: r1 });
    }
  });
  it('Bird authors Numbers', () => {
    const bird = bundledLayout('bird') as Layout;
    const num = bird.layers.find((layer) => layer.id === 'num');
    expect(num?.bindings).toEqual({
      LHP: { kind: 'kp', symbol: '1' },
      LHR: { kind: 'kp', symbol: '2' },
      LHM: { kind: 'kp', symbol: '3' },
      LHI: { kind: 'kp', symbol: '4' },
      LBC: { kind: 'kp', symbol: '5' },
      RBC: { kind: 'kp', symbol: '6' },
      RHI: { kind: 'kp', symbol: '7' },
      RHM: { kind: 'kp', symbol: '8' },
      RHR: { kind: 'kp', symbol: '9' },
      RHP: { kind: 'kp', symbol: '0' },
      RBM: { kind: 'kp', symbol: ',' },
      RBR: { kind: 'kp', symbol: '.' },
    });
    // The author's thumbs are space, Shift and the Symbols hold: Numbers types on no thumb.
    expect(num?.bindings.L0).toBeUndefined();
    expect(num?.bindings.L1).toBeUndefined();
    expect(num?.bindings.R0).toBeUndefined();
    expect(num?.bindings.R1).toBeUndefined();
    // Numbers is reached from Symbols' L1; the base layer holds none of it.
    expect(bird.layers[0].bindings.L1).toEqual({ kind: 'trans' });
    // The Symbols hold and the sym L1 hold reach Numbers, and the resolver types a digit with both
    // held in turn.
    const compiled = compileLayout(bird);
    const reach = (id: string) =>
      reachKeys(compiled, compiled.layerIndex.get(id) as number).map(
        (k) => compiled.keys[k.pos].id,
      );
    expect(reach('sym')).toEqual(['R1']);
    expect(reach('num')).toContain('L1');
    expect(trace(bird, '7').out).toBe('7');
  });

  it('Bird Numbers blocks both held thumbs', () => {
    const bird = bundledLayout('bird') as Layout;
    const compiled = compileLayout(bird);
    const numIdx = compiled.layerIndex.get('num')!;
    // Reaching Numbers holds Symbols on R1 and Numbers' own hold on L1: every thumb of both hands
    // is busy, so Numbers blocks L0, L1, R0 and R1.
    expect(
      blockedThumbs(compiled, numIdx)
        .map((pos) => compiled.keys[pos].id)
        .sort(),
    ).toEqual(['L0', 'L1', 'R0', 'R1']);
    // The reach report marks both holds, R1 and L1, as the way onto Numbers: both `held`.
    const reach = reachKeys(compiled, numIdx);
    const howOf = (id: string) => reach.find((k) => compiled.keys[k.pos].id === id)?.how;
    expect(howOf('R1')).toBe('held');
    expect(howOf('L1')).toBe('held');
  });

  it('Bird Numbers follows both thumb holds', () => {
    const bird = bundledLayout('bird') as Layout;
    const compiled = compileLayout(bird);
    const numLayer = compiled.layerIndex.get('num')!;
    const r1 = compiled.keyIndex.get('R1')!;
    const l1 = compiled.keyIndex.get('L1')!;
    const rhi = compiled.keyIndex.get('RHI')!;
    // Both holds down: Numbers is up and RHI types 7.
    const both = new Machine(compiled);
    both.perform({ type: 'hold_press', pos: r1 });
    both.perform({ type: 'hold_press', pos: l1 });
    expect(both.isLayerActive(numLayer)).toBe(true);
    expect(both.perform({ type: 'tap', pos: rhi })[0].symbols).toBe('7');
    // Symbols released first, Numbers' hold still down: Numbers goes inactive and RHI types h.
    const symFirst = new Machine(compiled);
    symFirst.perform({ type: 'hold_press', pos: r1 });
    symFirst.perform({ type: 'hold_press', pos: l1 });
    symFirst.perform({ type: 'hold_release', pos: r1 });
    expect(symFirst.isLayerActive(numLayer)).toBe(false);
    expect(symFirst.perform({ type: 'tap', pos: rhi })[0].symbols).toBe('h');
    // Numbers' hold released first, Symbols still down: RHI no longer types 7 (transparent to base h).
    const numFirst = new Machine(compiled);
    numFirst.perform({ type: 'hold_press', pos: r1 });
    numFirst.perform({ type: 'hold_press', pos: l1 });
    numFirst.perform({ type: 'hold_release', pos: l1 });
    expect(numFirst.isLayerActive(numLayer)).toBe(false);
    expect(numFirst.perform({ type: 'tap', pos: rhi })[0].symbols).toBe('h');
  });

  it('Bird authors alpha combos', () => {
    const bird = bundledLayout('bird') as Layout;
    const base = bird.layers[0].bindings;
    const idOf = (symbol: string) =>
      Object.entries(base).find(
        ([, binding]) => binding.kind === 'kp' && binding.symbol === symbol,
      )![0];
    const [c, l, w, m, g] = ['c', 'l', 'w', 'm', 'g'].map(idOf);
    const baseId = bird.layers[0].id;
    const combo = (symbol: string, keys: [string, string]) => ({
      id: symbol,
      keys: [...keys],
      binding: { kind: 'kp' as const, symbol },
      layers: [baseId],
    });
    expect(bird.combos).toContainEqual(combo('v', [c, l]));
    expect(bird.combos).toContainEqual(combo('z', [w, m]));
    expect(bird.combos).toContainEqual(combo('q', [m, g]));

    // The analysis types them: pressing the chord of each combo types its letter.
    const compiled = compileLayout(bird);
    const sim = new Machine(compiled);
    for (const symbol of ['v', 'z', 'q'] as const) {
      const comboIdx = compiled.combos.findIndex(
        (cc) => cc.binding.kind === 'kp' && cc.binding.symbol === symbol,
      );
      expect(comboIdx).toBeGreaterThanOrEqual(0);
      expect(sim.perform({ type: 'chord', combo: comboIdx })[0].symbols).toBe(symbol);
    }
  });
});

const magicRomak = bundledLayout('magic-romak')!;

/** Each layout written in code as its definition builds it, before its home row mods. */
const BEFORE = new Map([...CLASSIC_LAYOUTS, ...SMALL_LAYOUTS].map((l) => [l.id, l]));

/** The chord that one-shots Accents, as `explain` names its step. */
const ACCENTS_COMBO = 'combo:accents';

/**
 * A base layer with the letters every accent composes with, on whatever keys the board has. A
 * Qwerty import would not do: the small boards drop half its letters.
 */
const BASE_LETTERS = [...'aeiouycn'];

function boardWithDefaults(preset: string, mirrorAccents = false): Layout {
  const geometry = getGeometryPreset(preset);
  const defaults = defaultLayers(geometry, { mirrorAccents });
  const free = geometry.keys.filter((k) => !k.thumb).map((k) => k.id);
  const letters: Record<string, Binding> = {};
  BASE_LETTERS.forEach((c, i) => {
    letters[free[i]] = { kind: 'kp', symbol: c };
  });
  return {
    format: 'layerbench/layout@1',
    name: `Defaults on ${preset}`,
    hostLocale: 'symbols',
    geometry: { preset },
    keys: { space: defaults.spaceKey },
    layers: [{ id: 'base', bindings: { ...letters, ...defaults.base } }, ...defaults.layers],
    combos: [accentsCombo('base', geometry)],
    conditionalLayers: defaults.conditionalLayers,
  };
}

function trace(layout: Layout, text: string) {
  const r = explain(compileLayout(layout), text, { caseMode: 'fold', crossWord: 'reset' });
  return {
    ...r,
    keys: r.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key),
    out: r.steps.map((s) => s.symbols).join(''),
  };
}

describe('the default layers on every board', () => {
  for (const preset of GEOMETRY_PRESET_IDS) {
    describe(preset, () => {
      const layout = boardWithDefaults(preset);
      const compiled = compileLayout(layout);
      const producible = producibleSymbols(compiled);

      it("types every digit and symbol of the default layers, and German's letters", () => {
        const missing = [...'0123456789', ...defaultLayerSymbols(), ...'ßäöü'].filter(
          (c) => !producible.has(c),
        );
        expect(missing).toEqual([]);
      });

      it('writes all six languages', () => {
        for (const tag of Object.keys(LANGUAGE_PROFILES)) {
          const c = layoutLanguageCoverage(compiled, tag);
          expect([tag, c?.missingRequired, c?.missingOptional, c?.missingPunctuation]).toEqual([
            tag,
            [],
            [],
            [],
          ]);
        }
      });

      it('writes all six languages with Accents mirrored too', () => {
        const mirrored = compileLayout(boardWithDefaults(preset, true));
        for (const tag of Object.keys(LANGUAGE_PROFILES))
          expect([tag, layoutLanguageCoverage(mirrored, tag)?.missingRequired]).toEqual([tag, []]);
      });

      it('types an accent, a digit and a symbol through the analysis', () => {
        const t = trace(layout, 'ñ 7 % è');
        expect(t.out).toBe('ñ 7 % è');
        expect(t.coverage.unproducible.size).toBe(0);
      });
    });
  }
});

describe('the default layers, board by board', () => {
  it('reach Accents with three presses for an accent it has no key for: the combo, the accent, the letter', () => {
    const t = trace(boardWithDefaults('3x5+2'), 'û');
    expect(t.keys).toEqual([ACCENTS_COMBO, 'RBC', 'LTC']);
  });

  it('type the most frequent accented letters, ñ, ç and ß with a key each', () => {
    expect(trace(boardWithDefaults('3x5+2'), 'é ã ñ ç ß').keys).toEqual([
      ...[ACCENTS_COMBO, 'RHM', 'L0'],
      ...[ACCENTS_COMBO, 'LBI', 'L0'],
      ...[ACCENTS_COMBO, 'LHI', 'L0'],
      ...[ACCENTS_COMBO, 'LBM', 'L0'],
      ...[ACCENTS_COMBO, 'LTR'],
    ]);
    // With no bottom row ñ is on the right pinky's home key, and an accented letter is two presses.
    expect(trace(boardWithDefaults('1222+2'), 'ñ é').keys).toEqual([
      ...[ACCENTS_COMBO, 'RHP', 'L0'],
      ...[ACCENTS_COMBO, 'RHI', 'LTM'],
    ]);
  });

  it("carry the accented letters the corpora use most, German's among them, and qu", () => {
    expect(defaultAccentMacros().sort()).toEqual([...'éóáãàíèêúõùôòìâîäöü', 'qu'].sort());
  });

  it('hold only Symbols on the right inner thumb: nothing there taps Accents', () => {
    expect(defaultLayers(getGeometryPreset('3x5+2')).base.R0).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'none' },
      hold: { kind: 'mo', layer: 'sym' },
    });
  });

  it('put 0 on the right outer thumb, or on the inner one when there is none', () => {
    const zero = (preset: string) => {
      const num = defaultLayers(getGeometryPreset(preset)).layers[0].bindings;
      return Object.entries(num)
        .filter(([, b]) => JSON.stringify(b).includes('"0"'))
        .map(([id]) => id);
    };
    expect(zero('1333+2')).toEqual(['R1']);
    expect(zero('3x6+3')).toEqual(['R1']);
    expect(zero('13332+1')).toEqual(['R0']);
    expect(zero('ansi')).toEqual(['RTO']);
  });

  it('spread Numbers and Symbols over 34 keys, with no Extras on a board that has them all', () => {
    const d = defaultLayers(getGeometryPreset('3x5+2'));
    expect(d.layers.map((l) => l.id)).toEqual(['num', 'sym', 'accents']);
    expect(d.conditionalLayers).toEqual([]);
    const [num, sym] = d.layers;
    for (const [id, s] of Object.entries({ ...NUMBERS_CORE, ...NUMBERS_OUTER }))
      expect(num.bindings[id]).toEqual({ kind: 'kp', symbol: s });
    for (const [id, s] of Object.entries({ ...SYMBOLS_CORE, ...SYMBOLS_OUTER }))
      expect(sym.bindings[id]).toEqual({ kind: 'kp', symbol: s });
  });

  it('put on Extras what a board has no key for: pairs whole and the rest on the prime keys, accents beside their place', () => {
    const extras = (preset: string) =>
      defaultLayers(getGeometryPreset(preset)).layers.find((l) => l.id === 'extras')?.bindings;
    const kps = (table: Record<string, string>) =>
      Object.fromEntries(Object.entries(table).map(([id, s]) => [id, { kind: 'kp', symbol: s }]));
    const macro = (symbols: string): Binding => ({ kind: 'macro', symbols });
    const dead = (diacritic: string): Binding => ({ kind: 'dead_key', diacritic });
    // No outer keys at all: the four pairs on the home rows, `: ;` on the cheapest two, the symbols
    // on their own on the next cheapest, and eight of the ten accents past the 24 keys. Extras' thumbs
    // are both holding: `^` and `î`, with no finger key left, are on Accents' right thumbs.
    expect(extras('1333+2')).toEqual({
      '*': { kind: 'trans' },
      ...kps({ RHI: ':', RHM: ';', LHM: '«', LHI: '»', RHR: '¿', RHP: '?', LHP: '¡', LHR: '!' }),
      ...kps({ RTM: '£', LTM: 'ª', RBI: 'ı', LBI: '§', LTI: 'æ' }),
      ...{ LTR: dead('`'), LBM: dead('´'), LBR: dead('¨'), RBM: dead('~') },
      ...{ RTI: macro('ù'), RTR: macro('ì'), RBR: macro('ú') },
    });
    const accents = defaultLayers(getGeometryPreset('1333+2')).layers.find(
      (l) => l.id === 'accents',
    )?.bindings;
    expect([accents?.R0, accents?.R1]).toEqual([dead('^'), macro('î')]);
    // No pinky bottom and no inner top: `«` and `»`, and the symbols and the accents those keys had.
    expect(extras('23332+2')).toEqual({
      '*': { kind: 'trans' },
      ...kps({ RHI: '«', RHM: '»', RHR: 'ª', LHI: 'ı', LTI: 'æ' }),
      ...{ LBR: dead('¨'), RTI: macro('ù'), RBR: macro('î') },
    });
    expect(defaultLayers(getGeometryPreset('1333+2')).conditionalLayers).toEqual([
      EXTRAS_CONDITION,
    ]);
  });

  it('give a key a pair left on Symbols to the most used symbol with no key of its own', () => {
    const sym = defaultLayers(getGeometryPreset('1333+2')).layers[1].bindings;
    // `?`, `!` and `:` went to Extras with `¿`, `¡` and `;`.
    expect([sym.RHI, sym.RBI, sym.RTR]).toEqual([...'€°º'].map((s) => ({ kind: 'kp', symbol: s })));
  });

  it('bring Extras on by holding Numbers, then Symbols from there', () => {
    const t = trace(boardWithDefaults('1333+2'), '£ 7');
    expect(t.out).toBe('£ 7');
    expect(t.keys).toEqual(['L0', 'R0', 'RTM', 'L0', 'L0', 'RTI']);
  });

  it('bring Extras on by holding Symbols, then Numbers from there, too', () => {
    // The condition names Symbols first, so that is the order pressed: L0 holds Numbers on Symbols.
    const layout = boardWithDefaults('1333+2');
    const symbolsFirst = { ...layout, conditionalLayers: [{ if: ['sym', 'num'], then: 'extras' }] };
    const t = trace(symbolsFirst, '£');
    expect(t.out).toBe('£');
    expect(t.keys).toEqual(['R0', 'L0', 'RTM']);
  });

  const withExtras = GEOMETRY_PRESET_IDS.filter(
    (preset) =>
      getGeometryPreset(preset).family !== 'rowstagger' &&
      boardWithDefaults(preset).layers.some((l) => l.id === 'extras'),
  );

  it('have boards with Extras to bring on by both inner thumbs', () => {
    expect(withExtras.length).toBeGreaterThan(0);
  });

  for (const preset of withExtras) {
    const layout = boardWithDefaults(preset);
    const extras = layout.layers.find((l) => l.id === 'extras')?.bindings ?? {};
    it(`${preset}: bring Extras on by holding both inner thumbs, in either order`, () => {
      // A symbol only Extras has, typed with each layer held first.
      const [key, binding] = Object.entries(extras).find(([, b]) => b.kind === 'kp') ?? [];
      const symbol = binding?.kind === 'kp' ? (binding.symbol ?? '') : '';
      for (const [order, first] of [
        [['num', 'sym'], 'L0'],
        [['sym', 'num'], 'R0'],
      ] as const) {
        const t = trace(
          { ...layout, conditionalLayers: [{ if: [...order], then: 'extras' }] },
          symbol,
        );
        expect([order, t.out, t.keys]).toEqual([
          order,
          symbol,
          [first, first === 'L0' ? 'R0' : 'L0', key],
        ]);
      }
    });
  }

  it('give a board with no bottom row Extras for what that row held', () => {
    const d = defaultLayers(getGeometryPreset('1222+2'));
    expect(d.layers.map((l) => l.id)).toEqual(['num', 'sym', 'extras', 'accents']);
    // `;` beside `:` where `=` was. The left thumbs are free on Symbols, the right one holding it:
    // `=` on the space key, which holds Numbers there too, and `ı` beside it, every finger key of the
    // four layers being taken.
    expect(d.layers[1].bindings.RTM).toEqual({ kind: 'kp', symbol: ';' });
    expect(d.layers[1].bindings.L0).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'kp', symbol: '=' },
      hold: { kind: 'mo', layer: 'num' },
    });
    expect(d.layers[1].bindings.L1).toEqual({ kind: 'kp', symbol: 'ı' });
    expect(d.layers[1].bindings.R1).toBeUndefined();
    // What has no room on Extras is on Accents.
    const t = trace(boardWithDefaults('1222+2'), '[ * « 3 ; € § ¿ = | ı º £');
    expect(t.out).toBe('[ * « 3 ; € § ¿ = | ı º £');
    expect(t.coverage.unproducible.size).toBe(0);
    // A layout there is given them as the board has them: its space on the inner L0, which holds
    // Numbers, and Symbols held on the right one.
    const eighteen = eighteenKeys();
    expect(eighteen.keys.space).toBe('L0');
    expect(eighteen.layers.slice(1)).toEqual(d.layers);
  });

  it('hold Numbers on the space bar of a row-stagger board, and arm Symbols from there', () => {
    const d = defaultLayers(getGeometryPreset('ansi'));
    expect(Object.keys(d.base).sort()).toEqual(['L0', 'R0']);
    expect(d.layers[0].bindings.RHO).toEqual({ kind: 'sl', layer: 'sym' });
    expect(d.layers[0].bindings.RTO).toEqual({ kind: 'kp', symbol: '0' });
    // One space bar for both thumbs: Accents is the left ring and middle fingers' chord.
    expect(accentsComboKeys(getGeometryPreset('ansi'))).toEqual(['LHR', 'LHM']);
    const t = trace(boardWithDefaults('ansi'), 'ñ');
    expect(t.out).toBe('ñ');
    expect(t.keys).toEqual([ACCENTS_COMBO, 'LHI']);
  });

  it('carry each dead key the six languages need', () => {
    expect(defaultDeadKeys().sort()).toEqual(['^', '`', '~', '¨', '´'].sort());
  });

  it("put each of Symbols' outer marks beside its look-alike, and « beside »", () => {
    const keyOf = (s: string) => Object.entries(SYMBOLS_CORE).find(([, x]) => x === s)?.[0];
    const outer = (s: string) => Object.entries(SYMBOLS_OUTER).find(([, x]) => x === s)?.[0];
    const g = getGeometryPreset('3x5+2');
    for (const [mark, like] of [
      [';', ':'],
      ['¿', '?'],
      ['¡', '!'],
    ])
      expect([mark, sideBySide(g, outer(mark) ?? '', keyOf(like) ?? '')]).toEqual([mark, true]);
    expect(sideBySide(g, outer('«') ?? '', outer('»') ?? '')).toBe(true);
  });

  it('type the accents on a board with no bottom row too', () => {
    expect(trace(boardWithDefaults('1222+2'), 'ã é ê ü').out).toBe('ã é ê ü');
  });
});

/** What a key of Accents types, or the accent it is the dead key of. */
function typedBy(b: Binding | undefined): string {
  if (b?.kind === 'dead_key') return b.diacritic ?? '';
  if (b?.kind === 'macro') return b.symbols ?? '';
  return b?.kind === 'kp' ? (b.symbol ?? '') : '';
}

/** A row of Accents as drawn: the left hand pinky to inner, or the right hand inner to pinky. */
function accentsRow(row: string, hand: 'L' | 'R'): string[] {
  const columns = hand === 'L' ? 'PRMIC' : 'CIMRP';
  return [...columns].map((c) => typedBy(ACCENTS[`${hand}${row}${c}`]));
}

describe('Accents, on the 30 main keys in groups to remember', () => {
  it('fills all 30 keys, and nothing past them', () => {
    expect(Object.keys(ACCENTS)).toHaveLength(30);
    for (const id of Object.keys(ACCENTS)) expect(id).toMatch(/^[LR][THB][PRMIC]$/);
  });

  it('types the accented vowels with the right hand: a row per accent, a column per vowel', () => {
    // Inner column out: u a e o i. Grave on top, acute on home, circumflex below, `^` where `û` is.
    expect(accentsRow('T', 'R')).toEqual([...'ùàèòì']);
    expect(accentsRow('H', 'R')).toEqual([...'úáéóí']);
    expect(accentsRow('B', 'R')).toEqual(['^', ...'âêôî']);
  });

  it("has German's letters, the tilde's and the ligatures in a row each on the left", () => {
    expect(accentsRow('T', 'L')).toEqual(['`', 'ß', 'qu', 'œ', 'æ']);
    expect(accentsRow('H', 'L')).toEqual([...'öäüñ', '´']);
    expect(accentsRow('B', 'L')).toEqual(['¨', ...'õçã', '~']);
  });
});

describe('Accents mirrored for a layout that types its vowels with the left hand', () => {
  it('counts the vowels each hand types on the base layer, a thumb tap among them', () => {
    const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
    expect(vowelsOnLeft({ LHP: kp('a'), LTM: kp('e'), RTI: kp('i') })).toBe(true);
    expect(vowelsOnLeft({ LHP: kp('a'), RTI: kp('i'), RTR: kp('o') })).toBe(false);
    expect(
      vowelsOnLeft({
        LHP: kp('a'),
        R0: { kind: 'hold_tap', tap: kp('e'), hold: { kind: 'mo', layer: 'sym' } },
      }),
    ).toBe(false);
  });

  // A layout written in code is its author's design and has no Accents. A document that has the
  // default layers carries its own Accents in its JSON, mirrored when its vowels are on the left.
  for (const layout of BUNDLED_LAYOUTS.filter(hasDefaultLayers)) {
    const left = vowelsOnLeft(layout.layers[0].bindings);
    it(`${layout.name}: ${left ? 'mirrored' : 'as drawn'}`, () => {
      const preset = 'preset' in layout.geometry ? layout.geometry.preset : '';
      const accents = layout.layers.find((l) => l.id === 'accents')?.bindings ?? {};
      const defaults = defaultLayers(getGeometryPreset(preset), { mirrorAccents: left });
      expect(accents).toEqual(defaults.layers.find((l) => l.id === 'accents')?.bindings);
    });
  }

  it('is given to a new layout that types its vowels with the left hand, and not to one that does not', () => {
    const geometry = getGeometryPreset('3x5+2');
    const accentsOf = (id: string) =>
      withNewLayoutDefaults(bundledLayout(id) as Layout, geometry).layers.find(
        (l) => l.id === 'accents',
      )?.bindings;
    for (const [id, mirrorAccents] of [
      ['dvorak', true],
      ['engram', true],
      ['qwerty', false],
    ] as const) {
      const base = (bundledLayout(id) as Layout).layers[0].bindings;
      expect([id, vowelsOnLeft(base)]).toEqual([id, mirrorAccents]);
      expect(accentsOf(id)).toEqual(
        defaultLayers(geometry, { mirrorAccents }).layers.find((l) => l.id === 'accents')?.bindings,
      );
    }
  });

  it('mirrors key for key, and the keys it puts on Extras with it', () => {
    const geometry = getGeometryPreset('23332+2');
    const layer = (mirror: boolean, id: string) =>
      defaultLayers(geometry, { mirrorAccents: mirror }).layers.find((l) => l.id === id)
        ?.bindings ?? {};
    for (const [id, b] of Object.entries(layer(false, 'accents')))
      expect([id, layer(true, 'accents')[mirrorKeyId(id)]]).toEqual([id, b]);
    const onExtras = (mirror: boolean) =>
      Object.values(layer(mirror, 'extras'))
        .map(typedBy)
        .filter((s) => !EXTRAS_ORDER.flat().includes(s) && s !== '')
        .sort();
    // The board lacks the same keys on both hands, so mirrored the same accents are past it.
    expect(onExtras(true)).toEqual(onExtras(false));
  });
});

/** The thumb keys of each layer that have a binding though a held thumb blocks them. */
function onBlockedThumbs(layout: Layout): string[] {
  const c = compileLayout(layout);
  return c.layers.flatMap((l) =>
    blockedThumbs(c, l.idx)
      .filter((pos) => !['trans', 'none'].includes(l.bindings[pos].kind))
      .map((pos) => `${l.id}/${c.keys[pos].id}`),
  );
}

describe('a thumb holding a layer leaves its hand no thumb key to type there', () => {
  for (const preset of GEOMETRY_PRESET_IDS)
    it(`${preset}: the default layers, Accents mirrored or not`, () => {
      expect(onBlockedThumbs(boardWithDefaults(preset))).toEqual([]);
      expect(onBlockedThumbs(boardWithDefaults(preset, true))).toEqual([]);
    });

  for (const layout of BUNDLED_LAYOUTS)
    it(`${layout.id}: every layer`, () => {
      expect(onBlockedThumbs(layout)).toEqual([]);
    });
});

describe("Accents keys a board lacks are on Extras, or past its finger keys on Accents' thumbs", () => {
  for (const preset of GEOMETRY_PRESET_IDS) {
    const geometry = getGeometryPreset(preset);
    if (geometry.family === 'rowstagger') continue;
    it(`${preset}: every key of Accents is on Accents or on Extras`, () => {
      const d = defaultLayers(geometry);
      const layer = (id: string) => d.layers.find((l) => l.id === id)?.bindings ?? {};
      const noBottom = !geometry.keys.some((k) => k.id === 'LBI');
      if (noBottom) return;
      const typed = new Set(
        [...Object.values(layer('accents')), ...Object.values(layer('extras'))].map(typedBy),
      );
      expect(
        Object.values(ACCENTS)
          .map(typedBy)
          .filter((s) => !typed.has(s)),
      ).toEqual([]);
    });
  }
});

describe("Magic Romak's layers: the defaults' Numbers, its keymap's Symbols, and no Extras or Accents", () => {
  const layer = (id: string) => magicRomak.layers.find((l) => l.id === id)?.bindings ?? {};
  const typed = (b: Binding | undefined): string | undefined =>
    b?.kind === 'kp' ? b.symbol : b?.kind === 'hold_tap' ? typed(b.tap) : undefined;

  it('Numbers and Symbols type what the core tables say', () => {
    for (const [id, s] of Object.entries(NUMBERS_CORE)) expect(typed(layer('num')[id])).toBe(s);
    for (const [id, s] of Object.entries(SYMBOLS_CORE)) expect(typed(layer('sym')[id])).toBe(s);
  });

  it('has neither Extras nor Accents, nor anything that reached them', () => {
    expect(magicRomak.layers.map((l) => l.id)).toEqual([
      'alpha1',
      'alpha2',
      'ccedil',
      'num',
      'sym',
    ]);
    expect(magicRomak.conditionalLayers ?? []).toEqual([]);
    expect(Object.keys(magicRomak.activators ?? {})).not.toContain('accents');
    // Alpha 2's right outer thumb is the keymap's apostrophe again.
    expect(layer('alpha2').R1).toEqual({ kind: 'kp', symbol: "'" });
    const named = JSON.stringify([magicRomak.layers, magicRomak.combos]);
    expect(named).not.toMatch(/"(extras|accents)"/);
  });

  it("has €, ° and º or ª on its keymap's combos, which type", () => {
    const combos = magicRomak.combos ?? [];
    // The keys in the order the keymap's file draws them.
    const named = (id: string) => combos.find((c) => c.id === id);
    expect(named('euro')).toMatchObject({ keys: ['RTI', 'RTM', 'RTR'], layers: ['sym'] });
    expect(named('degree')).toMatchObject({ keys: ['RBI', 'RBM', 'RBR'], layers: ['num'] });
    expect(named('ordinal')).toMatchObject({ keys: ['RHI', 'RHM', 'RHR'], layers: ['num'] });
    for (const id of ['euro', 'degree', 'ordinal']) expect(named(id)?.role).toBeUndefined();
    const made = producibleSymbols(compileLayout(magicRomak));
    for (const s of '€°ºª') expect(made.has(s)).toBe(true);
    // Held, the ordinal combo types the feminine one.
    expect(named('ordinal')?.binding).toMatchObject({ kind: 'hold_tap', hold: { symbol: 'ª' } });
  });

  it('has no ¿ or ¡: the keymap draws no hold on ? and !', () => {
    const combos = magicRomak.combos ?? [];
    for (const id of ['question', 'exclamation'])
      expect(combos.find((c) => c.id === id)?.binding.kind).toBe('kp');
    const made = producibleSymbols(compileLayout(magicRomak));
    expect(made.has('¿')).toBe(false);
    expect(made.has('¡')).toBe(false);
  });

  it('has the dead keys on the combos of Alpha 2, which type what no key does', () => {
    const dead = (magicRomak.combos ?? []).filter((c) => c.binding.kind === 'dead_key');
    expect(dead.map((c) => c.id)).toEqual(['diaeresis', 'circumflex', 'acute', 'grave', 'tilde']);
    for (const c of dead) expect(c.role).toBeUndefined();
    // Alpha 2 has `é` and `ã`, and the dead keys the rest: the cheapest way types each.
    expect(trace(magicRomak, 'ñ è ü').out).toBe('ñ è ü');
    expect(trace(magicRomak, 'ñ').keys).toContain('combo:tilde');
    expect(trace(magicRomak, 'é').keys.join(' ')).not.toContain('combo:');
  });

  it('types with ten of its combos: `;`, `à`, the dead keys, `€`, `°` and `º`', () => {
    const typing = (magicRomak.combos ?? []).filter((c) => c.role !== 'command');
    expect(typing.map((c) => c.id).sort()).toEqual(
      [
        'acute',
        'agrave',
        'circumflex',
        'degree',
        'diaeresis',
        'euro',
        'grave',
        'ordinal',
        'semicolon',
        'tilde',
      ].sort(),
    );
    // The rest are the keyboard's: the letters of Alpha 1's chords, `- ? ! :` and Numbers' `g j k |`.
    const commands = (magicRomak.combos ?? []).filter((c) => c.role === 'command');
    expect(commands.length).toBe((magicRomak.combos ?? []).length - 10);
  });
});

describe("Magic Romak types `;` as the keymap's combo", () => {
  it('RBM and RBR together, on Alpha 1 and on Numbers', () => {
    expect(magicRomak.combos?.find((c) => c.id === 'semicolon')).toMatchObject({
      keys: ['RBM', 'RBR'],
      binding: { kind: 'kp', symbol: ';' },
      layers: ['alpha1', 'num'],
    });
    // Numbers held for the digits, the combo between them.
    const t = trace(magicRomak, '7;8');
    expect(t.out).toBe('7;8');
    expect(t.keys).toEqual(['L0', 'RTI', 'combo:semicolon', 'RTM']);
  });

  it('the combo, where it had to go through Dead keys', () => {
    expect(trace(magicRomak, ';').keys).toEqual(['combo:semicolon']);
  });
});

/**
 * What each layout with layers past its base cannot type of the digits, the default layers'
 * symbols and German's letters: its author's layers and combos type what they type, and these are
 * what they leave out, for an edit in the app to add. Magic Romak's keymap has no way to
 * `£ § « » ı ß œ æ`, and its file draws no `¿` or `¡`, so French and German lack a letter, and
 * Spanish its two marks. Romak has Magic Romak's Numbers and Symbols and no dead key, so it lacks
 * those and `ñ ä ö ü` too. RSTHD's author's Numpad types its digits, and its Special layer its
 * symbols, and no more.
 */
const UNTYPED: Record<string, string> = {
  'magic-romak': '¡£§«»¿ßæıœ',
  romak: '¡£§«»¿ßæıœñäöü',
  'hands-down-neu': '\\ªº«»ı¿¡ß',
  'hands-down-gold': '\\ªº«»ı¿¡ß',
  'hands-down-promethium': '\\ªº«»ı¿¡ß',
  'hands-down-vibranium': '\\ªº«»ı¿¡ß',
  rsthd: '\\`£§ªº°«»ı¿¡ßœæñçäöü€',
  't-34': '€£§ªº°«»ı¿¡ßœæ',
  'magic-sturdy': '€£§ªº°«»ı¿¡ßœæñçäöü',
  enthium: '&()€£§ªº°«»ı¿¡ßœæñçäöü',
  finch: '€£§ªº°~^"?«»ı¿¡ßœæñçäöü',
  caksoylar: '{}|€£§ªº°~"<>:?«»ı¡ßœæñçäöü',
  'ben-vallack-piano': '€§ªº°«»ı¿¡ßœæñçäöü',
  bird: '¡£§ª«°º»¿ßäæçñöüıœ€',
};

/** A language's letters and marks, all of them: what a layout with no accent of its own lacks. */
function everyLetter(tag: string): string[][] {
  const p = LANGUAGE_PROFILES[tag];
  return [p.required, p.optional ?? [], p.punctuation ?? []];
}

/**
 * The marks each layout with no Numbers or Symbols types: those its author places and any assumed
 * Shift pairs. Digits, accents and every other symbol are left to an edit in the app.
 */
const TYPES: Record<string, string> = {
  qwerty: ',./;',
  dvorak: "',.;",
  colemak: ',./;',
  'colemak-dh': ',./;',
  graphite: "'-./",
  gallium: "',.;",
  canary: "',./",
  sturdy: "',-.;",
  aptv3: "',./;",
  night: '\',./;":<>?',
  dusk: "',./_",
  recurva: "',.;",
  focal: "',.;",
  nerps: "',.;",
  engram: '"\',-.?',
  sunlight: ',-./;=',
  snth: "',./=",
  aptmak: "',./;",
  'bird-30': "',./",
  nordrassil: "',-./;",
  uno: "',-./",
};

/** Every language but English, lacked whole: by a layout whose layers have no accents. */
const ACCENTLESS = Object.fromEntries(
  Object.keys(LANGUAGE_PROFILES)
    .filter((tag) => tag !== 'en')
    .map((tag) => [tag, everyLetter(tag)]),
);

/**
 * What each layout with layers past its base lacks of each language, where it lacks anything: its
 * required letters, its optional ones and its punctuation. Magic Romak's lack what its keymap has no
 * way to: `ß`, `œ` and `æ`, the French quotes, `¿` and `¡`. Romak's lack what its write-up and
 * Magic Romak's Numbers and Symbols have no way to: it types Portuguese in full but for `ü`, and none
 * of the other languages' own.
 */
const LACKS: Record<string, Record<string, string[][]>> = {
  romak: {
    pt: [[], ['ü'], []],
    es: [['ñ', 'ü'], [], ['¿', '¡']],
    fr: [['è', 'ë', 'î', 'ï', 'ù', 'û', 'ü', 'ÿ', 'œ'], ['æ'], ['«', '»']],
    it: [['è', 'ì', 'î', 'ò', 'ù'], [], []],
    de: [['ä', 'ö', 'ü', 'ß'], [], []],
  },
  'magic-romak': {
    es: [[], [], ['¿', '¡']],
    fr: [['œ'], ['æ'], ['«', '»']],
    de: [['ß'], [], []],
  },
  ...Object.fromEntries(
    ['hands-down-neu', 'hands-down-gold', 'hands-down-promethium', 'hands-down-vibranium'].map(
      (id) => [id, { es: [[], [], ['¿', '¡']], fr: [[], [], ['«', '»']], de: [['ß'], [], []] }],
    ),
  ),
  rsthd: ACCENTLESS,
  't-34': { es: [[], [], ['¿', '¡']], fr: [['œ'], ['æ'], ['«', '»']], de: [['ß'], [], []] },
  'magic-sturdy': ACCENTLESS,
  enthium: ACCENTLESS,
  finch: ACCENTLESS,
  caksoylar: { ...ACCENTLESS, es: [everyLetter('es')[0], [], ['¡']] },
  'ben-vallack-piano': ACCENTLESS,
  bird: ACCENTLESS,
};

/**
 * The digits, the default layers' symbols and German's letters: what a layout's layers may leave
 * out.
 */
const EVERY_DEFAULT = [...new Set([...'0123456789', ...defaultLayerSymbols(), ...'ßäöü'])];

/** The ids of the layouts written in code. */
const WRITTEN = [...BEFORE.keys()].filter((id): id is string => id !== undefined);

/** The ids of the layouts the Library has, written in code or added as documents. */
const LIBRARY: ReadonlySet<string> = new Set(BUNDLED_LAYOUTS.map((l) => l.id as string));

/**
 * What is wrong with `UNTYPED` and `TYPES`, given the ids of the layouts written in code and those
 * the Library has: a layout written in code in neither, a layout in both, or one the Library has
 * not. They say what a definition leaves out, which is the definition's to pin. A layout a change
 * made a document, which a request does for any layout written in code (`library-edit/plan.ts`), is
 * no longer one: its file is what a reviewer reads, and an edit that types one key more is the
 * edit the app offers, so nothing of it is pinned any more, and its entries are left alone.
 */
function tableProblems(
  written: readonly string[],
  library: ReadonlySet<string>,
  tables: { UNTYPED: Record<string, string>; TYPES: Record<string, string> } = { UNTYPED, TYPES },
): string[] {
  const problems: string[] = [];
  const named = new Set([...Object.keys(tables.UNTYPED), ...Object.keys(tables.TYPES)]);
  for (const id of named) {
    if (!library.has(id)) problems.push(`${id} is named, and the Library has no such layout`);
    else if (id in tables.UNTYPED && id in tables.TYPES) {
      problems.push(`${id} is named in both UNTYPED and TYPES`);
    }
  }
  for (const id of written) {
    if (!named.has(id)) {
      problems.push(`${id} is written in code, and named in neither UNTYPED nor TYPES`);
    }
  }
  return problems;
}

describe('which bundled layouts have the default layers', () => {
  it('is none: every bundled layout is its author’s design', () => {
    expect(
      BUNDLED_LAYOUTS.filter((l) => hasDefaultLayers(l))
        .map((l) => l.id)
        .sort(),
    ).toEqual([]);
  });

  it('names every layout written in code in exactly one of UNTYPED and TYPES', () => {
    expect(tableProblems(WRITTEN, LIBRARY)).toEqual([]);
  });

  it('still does when a change has made any one of them a document', () => {
    for (const changed of WRITTEN) {
      const written = WRITTEN.filter((id) => id !== changed);
      expect(tableProblems(written, LIBRARY), changed).toEqual([]);
    }
  });

  it('says what is wrong, as the test names it', () => {
    expect(tableProblems(['nowhere'], LIBRARY)).toEqual([
      'nowhere is written in code, and named in neither UNTYPED nor TYPES',
    ]);
    expect(tableProblems([], new Set())).toHaveLength(
      Object.keys(UNTYPED).length + Object.keys(TYPES).length,
    );
    const both = { UNTYPED: { qwerty: '' }, TYPES: { qwerty: '' } };
    expect(tableProblems(['qwerty'], LIBRARY, both)).toEqual([
      'qwerty is named in both UNTYPED and TYPES',
    ]);
  });
});

describe("every bundled layout is its author's design, with what its layers leave out", () => {
  for (const layout of BUNDLED_LAYOUTS) {
    describe(layout.name, () => {
      const compiled = compileLayout(layout);
      const producible = producibleSymbols(compiled);
      const original = layout.id ? BEFORE.get(layout.id) : undefined;
      const everyDefault = EVERY_DEFAULT;
      const missing = () => everyDefault.filter((c) => !producible.has(c)).sort();
      const types = TYPES[layout.id ?? ''];
      const lacks = (tag: string) =>
        LACKS[layout.id ?? '']?.[tag] ?? (types === undefined ? undefined : ACCENTLESS[tag]);

      if (!hasDefaultLayers(layout)) {
        it("has no default layer nor anything that reached one, and keeps its author's layers", () => {
          expect(layout.layers.some((l) => ['accents', 'extras'].includes(l.id))).toBe(false);
          expect(layout.conditionalLayers ?? []).toEqual([]);
          expect(layout.combos?.some((c) => c.id === 'accents') ?? false).toBe(false);
          expect(JSON.stringify([layout.layers, layout.combos])).not.toMatch(/"(extras|accents)"/);
        });

        // What a layout leaves out is pinned for one written in code, where its definition decides
        // it. One a change made a document is its file, read there by whoever reviews the change:
        // an edit that types a key more is the edit the app offers, and no break. The languages it
        // states must be ones it types all the same (`lang/performance.test.ts`).
        if (!original) return;

        it("is its definition as it builds it, with its author's home row mods and nothing more", () => {
          const def = [...CLASSIC_DEFS, ...SMALL_DEFS].find((d) => d.id === layout.id);
          const built = def?.homeRowMods ? withHomeRowMods(original, def.homeRowMods) : original;
          expect(layout).toEqual({ ...built, languages: [...(def?.languages ?? ['en'])] });
        });

        it(
          types === undefined
            ? "types every digit, and of the default layers' symbols all its author's layers carry"
            : 'types the marks its author places and nothing else',
          () => {
            expect(missing()).toEqual(
              types === undefined
                ? [...(UNTYPED[layout.id ?? ''] ?? '')].sort()
                : everyDefault.filter((c) => !types.includes(c)).sort(),
            );
          },
        );

        it("writes each language but what its author's layers lack", () => {
          for (const tag of Object.keys(LANGUAGE_PROFILES)) {
            const c = layoutLanguageCoverage(compiled, tag);
            expect([tag, c?.missingRequired, c?.missingOptional, c?.missingPunctuation]).toEqual([
              tag,
              ...(lacks(tag) ?? [[], [], []]),
            ]);
          }
        });
        return;
      }

      it('has Accents, Numbers and Symbols, and Extras only where the board needs it', () => {
        const ids = layout.layers
          .map((l) => l.id)
          .filter((id) => DEFAULT_LAYER_ID_LIST.includes(id));
        const preset = 'preset' in layout.geometry ? layout.geometry.preset : '';
        const extras = defaultLayers(getGeometryPreset(preset)).layers.some(
          (l) => l.id === 'extras',
        );
        expect(ids).toEqual(['num', 'sym', ...(extras ? ['extras'] : []), 'accents']);
        expect(layout.layers.some((l) => ['dead', 'sym2'].includes(l.id))).toBe(false);
      });

      it("types every digit and symbol of the default layers, and German's letters", () => {
        expect(missing()).toEqual([]);
      });

      it('writes all six languages, every letter and mark', () => {
        for (const tag of Object.keys(LANGUAGE_PROFILES)) {
          const c = layoutLanguageCoverage(compiled, tag);
          expect([tag, c?.missingRequired, c?.missingOptional, c?.missingPunctuation]).toEqual([
            tag,
            [],
            [],
            [],
          ]);
        }
      });
    });
  }
});

/**
 * The guide's page on editing, whose table says what each layout with its author's layers cannot
 * type.
 */
const GUIDE = fileURLToPath(new URL('../../../../docs/guide/editing.md', import.meta.url));

/** The cells of a Markdown table row: a `\|` is a pipe inside a cell. */
function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replaceAll('\\|', '|'));
}

/**
 * The characters a cell lists: each bare one, each code span's (`` ` `` is the backtick), and a
 * range of two code spans (`0`-`9`) whole.
 */
function listed(cell: string): string[] {
  const out: string[] = [];
  for (const m of cell.matchAll(/`` (.+?) ``|`([^`]+)`-`([^`]+)`|`([^`]+)`|(\S)/gu)) {
    if (m[2] !== undefined) {
      const [from, to] = [m[2].codePointAt(0) ?? 0, m[3].codePointAt(0) ?? 0];
      for (let c = from; c <= to; c++) out.push(String.fromCodePoint(c));
    } else out.push(m[1] ?? m[4] ?? m[5]);
  }
  return out;
}

/**
 * A row of the guide's table: the layouts it names, as written, and what it says they cannot type.
 */
interface GuideRow {
  names: string;
  cannot: string[];
}

/** The rows of the table under "Layouts with their authors' layers", read by its columns' names. */
function guideRows(doc: string): GuideRow[] {
  const lines = doc.split('\n');
  const section = lines.indexOf("#### Layouts with their authors' layers");
  const header = lines.findIndex((l, i) => section >= 0 && i > section && l.startsWith('|'));
  if (header < 0) return [];
  const head = cells(lines[header]);
  const [name, cannot] = [head.indexOf('Layout'), head.indexOf('Cannot type')];
  const rows: GuideRow[] = [];
  for (let i = header + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const c = cells(lines[i]);
    rows.push({ names: c[name] ?? '', cannot: listed(c[cannot] ?? '') });
  }
  return rows;
}

const untyped = new WeakMap<Layout, string[]>();

/** What a layout cannot type of the digits, the default layers' symbols and German's letters. */
function untypedDefaults(layout: Layout): string[] {
  const known = untyped.get(layout);
  if (known) return known;
  const producible = producibleSymbols(compileLayout(layout));
  const found = EVERY_DEFAULT.filter((c) => !producible.has(c)).sort();
  untyped.set(layout, found);
  return found;
}

/**
 * The layouts of `layouts` a row names: "Hands Down Gold, Promethium, Vibranium" is three, the
 * later ones by the first one's leading words. A name none of them has is left out.
 */
function rowLayouts(names: string, layouts: readonly Layout[]): Layout[] {
  const parts = names.split(', ');
  const lead = parts[0].split(' ').slice(0, -1).join(' ');
  const called = (name: string) => layouts.find((l) => l.name === name);
  return parts.flatMap((p, i) => called(p) ?? (i > 0 ? called(`${lead} ${p}`) : undefined) ?? []);
}

/**
 * What is wrong with the guide's table, given the layouts written in code: a row naming one with no
 * layer past its base, or saying another than what the engine finds one cannot type; and one with
 * layers past its base that no row names. Rows are read by name against these alone: a change from
 * the app makes a layout a document, which may be renamed and is its file's to describe, so a name
 * no layout written in code has is left alone, as `UNTYPED` leaves a document.
 */
function guideProblems(rows: readonly GuideRow[], written: readonly Layout[]): string[] {
  const problems: string[] = [];
  const named = new Set<Layout>();
  for (const row of rows) {
    for (const layout of rowLayouts(row.names, written)) {
      named.add(layout);
      if (layout.layers.length < 2) {
        problems.push(`${layout.name} is named, and has no layer past its base`);
        continue;
      }
      const said = [...new Set(row.cannot)].sort().join(' ');
      const found = untypedDefaults(layout).join(' ');
      if (said !== found) {
        problems.push(`${layout.name}: the guide says it cannot type ${said}, the engine ${found}`);
      }
    }
  }
  for (const layout of written) {
    if (layout.layers.length > 1 && !named.has(layout)) {
      problems.push(`${layout.name} has layers past its base, and no row`);
    }
  }
  return problems;
}

describe("the guide's table of the layouts with their authors' layers", () => {
  const rows = guideRows(readFileSync(GUIDE, 'utf8'));
  const written = BUNDLED_LAYOUTS.filter((l) => WRITTEN.includes(l.id ?? ''));

  it('says what the engine finds each cannot type, and names each that has layers', () => {
    expect(guideProblems(rows, written)).toEqual([]);
  });

  it('still does when a change has made any one a document, under another name or not', () => {
    for (const changed of written) {
      const others = written.filter((l) => l !== changed);
      expect(guideProblems(rows, others), changed.id).toEqual([]);
    }
  });

  it('says what is wrong, as the test names it', () => {
    // Fixtures, so that a change to a bundled layout leaves this as it is.
    const pairA: Layout = { ...oneShotThumb(), id: 'pair-a', name: 'Pair A' };
    const pairB: Layout = { ...oneShotThumb(), id: 'pair-b', name: 'Pair B' };
    const flat: Layout = { ...adaptiveWithoutDefault(), id: 'flat', name: 'Flat' };
    // What each stands in for: a layout with layers past its base, and one with none.
    expect(pairA.layers.length).toBeGreaterThan(1);
    expect(flat.layers).toHaveLength(1);
    const layouts = [pairA, pairB, flat];
    const right: GuideRow = { names: 'Pair A, B', cannot: untypedDefaults(pairA) };
    expect(guideProblems([right], layouts)).toEqual([]);
    expect(guideProblems([], layouts)).toEqual([
      'Pair A has layers past its base, and no row',
      'Pair B has layers past its base, and no row',
    ]);
    expect(guideProblems([right, { names: 'Flat', cannot: [] }], layouts)).toEqual([
      'Flat is named, and has no layer past its base',
    ]);
    const short = { names: 'Pair A, B', cannot: right.cannot.slice(1) };
    expect(guideProblems([short], layouts).map((p) => p.split(':')[0])).toEqual([
      'Pair A',
      'Pair B',
    ]);
    // A name no layout written in code has is a document's, perhaps renamed: left alone.
    expect(guideProblems([right, { names: 'Nowhere', cannot: [] }], layouts)).toEqual([]);
  });
});

describe('layouts whose sources define no layer that types: their letters, thumbs and marks alone', () => {
  const layout = (id: string) => bundledLayout(id) as Layout;
  const base = (id: string) => layout(id).layers[0].bindings;
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

  it.each(['nordrassil', 'uno'])(
    '%s has one layer, no combo and no key that holds a layer',
    (id) => {
      expect(layout(id).layers.map((l) => l.id)).toEqual(['base']);
      expect(layout(id).combos).toBeUndefined();
      expect(layout(id).conditionalLayers).toBeUndefined();
      const kinds = new Set(Object.values(base(id)).map((b) => b.kind));
      for (const kind of ['hold_tap', 'lt', 'mo', 'sl', 'sk', 'tog'])
        expect([id, kind, kinds.has(kind as Binding['kind'])]).toEqual([id, kind, false]);
    },
  );

  it("gives Nordrassil space, an arcane key on each hand's inner thumb and t on the right", () => {
    const b = base('nordrassil');
    expect([b.L1, b.R1]).toEqual([kp(' '), kp('t')]);
    expect([b.L0?.kind, b.R0?.kind]).toEqual(['adaptive', 'adaptive']);
  });

  it('gives Uno the thumbs of its QMK keymap, i a under the left hand and r l under the right', () => {
    const b = base('uno');
    expect([b.L1, b.L0, b.R0, b.R1]).toEqual([kp('i'), kp('a'), kp('r'), kp('l')]);
    // Space is under the right middle finger, as the author draws it.
    expect(b.RHM).toEqual(kp(' '));
  });
});

describe("RSTHD's Symbols layer: the Special layer of its author's keymap", () => {
  const rsthd = bundledLayout('rsthd') as Layout;
  const layer = rsthd.layers.find((l) => l.id === 'sym')?.bindings ?? {};
  const typed = (b: Binding | undefined) => (b?.kind === 'kp' ? b.symbol : undefined);
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

  it('types the marks of the keymap on the keys the board has: brackets and angle brackets on the left, the number row’s marks on the home row', () => {
    expect(
      Object.fromEntries(
        Object.entries(layer)
          .filter(([, b]) => b.kind === 'kp')
          .map(([id, b]) => [id, typed(b)]),
      ),
    ).toEqual({
      ...{ LTP: '<', LTR: '>', LTM: '[', LTI: ']', RTI: ':', RTR: '{', RTP: '}' },
      ...{ LHP: '!', LHR: '@', LHM: '#', LHI: '$', LHC: '%' },
      ...{ RHC: '^', RHI: '&', RHM: '*', RHR: '(', RHP: ')' },
      ...{ LBR: '~', LBM: '_', LBI: '"', LBC: '|', RBC: '?', RBI: '+' },
    });
  });

  it('types no digit, and no symbol twice', () => {
    const symbols = Object.values(layer).flatMap((b) => typed(b) ?? []);
    expect(symbols.filter((s) => /\d/.test(s))).toEqual([]);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols).toHaveLength(23);
  });

  it('lets the keys its keymap leaves transparent show the base layer, and types nothing on its Alt-Backspace keys', () => {
    for (const id of ['LBP', 'RTM', 'RBM', 'RBR', 'RBP'])
      expect(layer[id]).toEqual({ kind: 'trans' });
    // What a layer leaves out types nothing, the Alt-Backspace keys of `LTC` and `RTC` among them.
    expect(layer['*']).toEqual({ kind: 'none' });
    for (const id of ['LTC', 'RTC']) expect(layer[id]).toBeUndefined();
  });

  it('is held on the right inner thumb, still typing what it typed, and leaves the outer ones transparent', () => {
    const base = rsthd.layers[0].bindings;
    expect(base.R0).toEqual({
      kind: 'hold_tap',
      tap: kp(' '),
      hold: { kind: 'mo', layer: 'sym' },
    });
    expect([base.L2, base.R1]).toEqual([{ kind: 'trans' }, { kind: 'trans' }]);
    const compiled = compileLayout(rsthd);
    const reach = reachKeys(compiled, compiled.layerIndex.get('sym') as number).map(
      (k) => compiled.keys[k.pos].id,
    );
    expect(reach.sort()).toEqual(['R0']);
  });

  it('types its symbols with the right thumb held, and its digits with the left', () => {
    const t = trace(rsthd, 'a < ( ?');
    expect(t.out).toBe('a < ( ?');
    expect(t.coverage.unproducible.size).toBe(0);
    expect(trace(rsthd, '7').out).toBe('7');
  });
});

describe('RSTHD Numbers', () => {
  const rsthd = bundledLayout('rsthd') as Layout;
  const typed = (b: Binding | undefined) => (b?.kind === 'kp' ? b.symbol : undefined);
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

  it('holds Numbers on the left inner thumb e and Symbols on the right inner thumb space', () => {
    const base = rsthd.layers[0].bindings;
    expect(base.L0).toEqual({
      kind: 'hold_tap',
      tap: kp('e'),
      hold: { kind: 'mo', layer: 'num' },
    });
    expect(base.R0).toEqual({
      kind: 'hold_tap',
      tap: kp(' '),
      hold: { kind: 'mo', layer: 'sym' },
    });
  });

  it("places the author's numpad on the right hand, and nothing on the hand holding", () => {
    const layer = rsthd.layers.find((l) => l.id === 'num')?.bindings ?? {};
    expect(Object.fromEntries(Object.entries(layer).map(([id, b]) => [id, typed(b)]))).toEqual({
      RTI: '7',
      RTM: '8',
      RTR: '9',
      RHI: '4',
      RHM: '5',
      RHR: '6',
      RBI: '1',
      RBM: '2',
      RBR: '3',
      R0: '0',
      RTP: '+',
      RHP: '-',
      RBP: '=',
      RTO: '*',
      RHO: '/',
    });
    // The numpad is written with the keypad usages, whose shifted half is the key itself.
    for (const b of Object.values(layer)) if (b?.kind === 'kp') expect(b.shifted).toBe(b.symbol);
  });

  it('types the digits with the left thumb held, and nothing the numpad leaves out', () => {
    const t = trace(rsthd, '789 456 123 0 + - = * /');
    expect(t.out).toBe('789 456 123 0 + - = * /');
    expect(t.coverage.unproducible.size).toBe(0);
  });

  it('types the numpad under Shift the way the keypad usages do, with or without a Shift held', () => {
    // The author's numpad keeps the keypad usages' output under Shift: each key's shifted half is
    // the key itself, so a Shift held changes nothing on any of the fifteen keys.
    const compiled = compileLayout(rsthd);
    const num = compiled.layerIndex.get('num')!;
    const pos = (id: string) => compiled.keyIndex.get(id)!;
    const keys = [
      'RTI',
      'RTM',
      'RTR',
      'RHI',
      'RHM',
      'RHR',
      'RBI',
      'RBM',
      'RBR',
      'R0',
      'RTP',
      'RHP',
      'RBP',
      'RTO',
      'RHO',
    ];
    for (const shift of [undefined, 'LBO', 'RBO']) {
      const sim = new Machine(compiled);
      sim.perform({ type: 'hold_press', pos: pos('L0') });
      expect(sim.isLayerActive(num)).toBe(true);
      if (shift !== undefined) sim.perform({ type: 'hold_press', pos: pos(shift) });
      const symbols = keys.map((id) => sim.perform({ type: 'tap', pos: pos(id) })[0].symbols);
      expect(symbols.join('')).toBe('7894561230+-=*/');
      if (shift !== undefined) sim.perform({ type: 'hold_release', pos: pos(shift) });
      sim.perform({ type: 'hold_release', pos: pos('L0') });
    }
  });
});

describe('RSTHD 42-key base', () => {
  const layout = bundledLayout('rsthd') as Layout;
  const typed = (b: Binding | undefined) => (b?.kind === 'kp' ? b.symbol : undefined);
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

  it("is on the 3x6+3 board, with Shift on the outer bottom keys and = and ' on the right outer column", () => {
    expect(layout.geometry).toEqual({ preset: '3x6+3' });
    const base = layout.layers[0].bindings;
    // The outer bottom keys are Shift, as the author's keymap has them: one per hand, each its own.
    // Physical Shift, not a one-shot: the key holds its modifier while pressed.
    expect(base.LBO).toEqual({ kind: 'mod', mod: 'LSHIFT' });
    expect(base.RBO).toEqual({ kind: 'mod', mod: 'RSHIFT' });
    // The right hand's outer column types = and ' where its board has the keys.
    expect(typed(base.RTO)).toBe('=');
    expect(typed(base.RHO)).toBe("'");
    // The inner thumbs still type e and space.
    expect(base.L0).toMatchObject({ kind: 'hold_tap', tap: kp('e') });
    expect(base.R0).toMatchObject({ kind: 'hold_tap', tap: kp(' ') });
  });

  it('types a capital by holding the Shift key it declares, LBO', () => {
    // The declared shift key is the left bottom outer key, held, as the author's keymap has it.
    expect(layout.keys.shift).toEqual({ key: 'LBO', kind: 'hold' });
    const base = layout.layers[0].bindings;
    const a = Object.keys(base).find((k) => base[k]?.kind === 'kp' && base[k].symbol === 'a');
    const t = explain(compileLayout(layout), 'A', { caseMode: 'model', crossWord: 'reset' });
    expect(t.steps.map((s) => s.symbols).join('')).toBe('A');
    // The hold press on LBO comes before the key that types the letter, and nothing else is held.
    expect(t.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key)).toEqual(['LBO', a]);
    expect(t.steps.filter((s) => s.kind === 'hold_press').map((s) => s.key)).toEqual(['LBO']);
  });

  it('RSTHD layer transparency', () => {
    // The author's keymap leaves the outer columns of its Special layer, and more of its Numpad's,
    // transparent: the base layer shows through them, the Shift and the = and ' of the 42-key board
    // among them.
    const rsthd = bundledLayout('rsthd') as Layout;
    const sym = rsthd.layers.find((l) => l.id === 'sym')?.bindings ?? {};
    const num = rsthd.layers.find((l) => l.id === 'num')?.bindings ?? {};
    for (const id of ['LTO', 'LHO', 'LBO', 'RTO', 'RHO', 'RBO'])
      expect(sym[id]).toEqual({ kind: 'trans' });
    for (const id of ['LTO', 'LHO', 'LBO', 'RTC', 'RBO'])
      expect(num[id]).toEqual({ kind: 'trans' });
    // The thumbs of the hand holding the layer are busy holding it, and stay absent.
    for (const id of ['R0', 'R1', 'R2']) expect(sym[id]).toBeUndefined();
    for (const id of ['L0', 'L1', 'L2']) expect(num[id]).toBeUndefined();
    // The free left thumbs of Symbols show the base layer through, the e of the inner one among
    // them: only the right hand is busy holding the layer.
    for (const id of ['L0', 'L1', 'L2']) expect(sym[id]).toEqual({ kind: 'trans' });
  });

  it('keeps the published Symbols layer index for share links', () => {
    const rsthd = bundledLayout('rsthd') as Layout;
    expect(rsthd.layers.map((l) => l.id)).toContain('base');
    expect(rsthd.layers.slice(1).map((l) => l.id)).toEqual(['sym', 'num']);
    const compiled = compileLayout(rsthd);
    expect(compiled.layerIndex.get('sym')).toBe(1);
    expect(compiled.layerIndex.get('num')).toBe(2);
  });

  it('types the e of the left inner thumb while Symbols is held on the right', () => {
    // With Symbols held on R0, the left thumb's transparency shows the base layer's e through it.
    const rsthd = bundledLayout('rsthd') as Layout;
    const compiled = compileLayout(rsthd);
    const sim = new Machine(compiled);
    sim.perform({ type: 'hold_press', pos: compiled.keyIndex.get('R0')! });
    expect(sim.isLayerActive(compiled.layerIndex.get('sym')!)).toBe(true);
    const tap = sim.perform({ type: 'tap', pos: compiled.keyIndex.get('L0')! });
    expect(tap[0].symbols).toBe('e');
    sim.perform({ type: 'hold_release', pos: compiled.keyIndex.get('R0')! });
  });
});

describe("home row mods: held only where an author's keymap holds them", () => {
  const heldMod = (b: Binding | undefined) =>
    b?.kind === 'hold_tap' && b.hold.kind === 'mod' ? b.hold.mod : undefined;
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

  // A layout written in code holds the mods its definition gives, which are its author's: those it
  // writes on its keys and those of `homeRowMods`. A document carries its own in its JSON.
  const heldBy = (layout: Layout, thumbs: ReadonlySet<string>) =>
    Object.fromEntries(
      Object.entries(layout.layers[0].bindings)
        .filter(([key]) => !thumbs.has(key))
        .map(([key, b]) => [key, heldMod(b)] as const)
        .filter(([, mod]) => mod !== undefined),
    );

  it.each([...CLASSIC_DEFS, ...SMALL_DEFS].map((d) => [d.id, d] as const))(
    '%s holds the modifiers its definition gives on its finger keys, and no others',
    (id, def) => {
      const layout = bundledLayout(id) as Layout;
      const g = layout.geometry;
      if (!('preset' in g)) throw new Error(`${layout.name} is not on a preset board`);
      const thumbs = new Set(
        getGeometryPreset(g.preset)
          .keys.filter((k) => k.thumb)
          .map((k) => k.id),
      );
      const written = classicLayout(def);
      const authored = def.homeRowMods ? withHomeRowMods(written, def.homeRowMods) : written;
      expect(heldBy(layout, thumbs)).toEqual(heldBy(authored, thumbs));
    },
  );

  it('are given by the definitions of Magic Sturdy, the four Hands Down and Ben Vallack Piano only', () => {
    expect(
      [...CLASSIC_DEFS, ...SMALL_DEFS]
        .filter((d) => d.homeRowMods !== undefined)
        .map((d) => d.id)
        .sort(),
    ).toEqual(
      // Those still written in code: one a change made a document holds what its file says.
      [
        'ben-vallack-piano',
        'hands-down-gold',
        'hands-down-neu',
        'hands-down-promethium',
        'hands-down-vibranium',
        'magic-sturdy',
      ].filter((id) => BEFORE.has(id)),
    );
  });

  it.each([...CLASSIC_DEFS, ...SMALL_DEFS].map((d) => [d.id] as const))(
    '%s holds a modifier on its base layer only',
    (id) => {
      for (const l of (bundledLayout(id) as Layout).layers.slice(1)) {
        for (const b of Object.values(l.bindings))
          expect(b.kind === 'hold_tap' && b.hold.kind).not.toBe('mod');
      }
    },
  );

  it("Magic Romak holds its keymap's home block mods", () => {
    const base = magicRomak.layers[0].bindings;
    const hold = (k: string) => (base[k]?.kind === 'hold_tap' ? base[k].hold : undefined);
    const gui: Binding = { kind: 'mod', mod: 'LGUI' };
    expect(
      Object.fromEntries(
        ['LHP', 'LHR', 'LHM', 'LHI', 'LBR', 'LBM', 'LBI', 'RHI', 'RHM', 'RHR', 'RHP', 'RBI'].map(
          (k) => [k, hold(k)],
        ),
      ),
    ).toEqual({
      // The pinkies hold a layer of shortcuts, which types nothing: left out.
      LHP: undefined,
      LHR: { kind: 'mod', mod: 'LCTRL' },
      LHM: { kind: 'mod', mod: 'LALT' },
      LHI: { kind: 'mod', mod: 'LSHIFT' },
      LBR: { ...gui, also: ['LSHIFT'] },
      LBM: { ...gui, also: ['LSHIFT'] },
      LBI: gui,
      RHI: { kind: 'mod', mod: 'LSHIFT' },
      RHM: { kind: 'mod', mod: 'LALT' },
      RHR: { kind: 'mod', mod: 'LCTRL' },
      RHP: undefined,
      RBI: gui,
    });
    // Each still types what it typed; the magic key is still the magic key.
    expect(base.RBI?.kind === 'hold_tap' && base.RBI.tap.kind).toBe('adaptive');
    expect(base.LHP).toEqual(kp('d'));
    // The keymap's , and . hold to move the cursor, which is editing, and are left as they were.
    expect(base.RBM).toEqual(kp(','));
    expect(base.RBR).toEqual(kp('.'));
  });

  it('go on any key that types: a letter, a mark, space, Repeat or an adaptive key', () => {
    const mod = (tap: Binding, m: string): Binding => ({
      kind: 'hold_tap',
      tap,
      hold: { kind: 'mod', mod: m as 'LGUI' },
    });
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'Types',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHP: kp('a'),
            RHP: kp(';'),
            RHM: kp(' '),
            LHM: { kind: 'key_repeat' },
            LHR: { kind: 'adaptive', default: kp('h'), triggers: [] },
          },
        },
      ],
    };
    const done = withHomeRowMods(layout, HOME_ROW_MODS).layers[0].bindings;
    expect(done.LHP).toEqual(mod(kp('a'), 'LGUI'));
    expect(done.RHP).toEqual(mod(kp(';'), 'LGUI'));
    expect(done.RHM).toEqual(mod(kp(' '), 'LALT'));
    expect(done.LHM).toEqual(mod({ kind: 'key_repeat' }, 'LALT'));
    expect(done.LHR).toMatchObject({
      tap: { kind: 'adaptive' },
      hold: { kind: 'mod', mod: 'LCTRL' },
    });
  });

  it('pass over a key with nothing on it or holding something already, and every other layer', () => {
    const layout: Layout = {
      format: 'layerbench/layout@1',
      name: 'Bare',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHP: kp('a'),
            LHR: { kind: 'none' },
            LHM: { kind: 'mo', layer: 'up' },
            LHI: { kind: 'lt', layer: 'up', tap: kp('t') },
            RHI: { kind: 'hold_tap', tap: kp('n'), hold: { kind: 'mo', layer: 'up' } },
            RHM: { kind: 'mod', mod: 'LCTRL' },
          },
        },
        { id: 'up', bindings: { LHP: kp('1') } },
      ],
    };
    const done = withHomeRowMods(layout, HOME_ROW_MODS);
    expect(done.layers[0].bindings).toEqual({
      ...layout.layers[0].bindings,
      LHP: { kind: 'hold_tap', tap: kp('a'), hold: { kind: 'mod', mod: 'LGUI' } },
    });
    expect(done.layers[1]).toBe(layout.layers[1]);
  });

  it('leave Ben Vallack Piano a one-shot Shift where its keymap has Repeat, the Shift for capitals', () => {
    const piano = bundledLayout('ben-vallack-piano') as Layout;
    expect(piano.keys.shift).toEqual({ key: 'L0', kind: 'sk' });
    const r = explain(compileLayout(piano), 'Tin', { caseMode: 'model', crossWord: 'reset' });
    expect(r.steps.map((s) => s.symbols).join('')).toBe('Tin');
    expect(r.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key)).toEqual([
      'L0',
      'LHI',
      'LHP',
      'RHI',
    ]);
  });
});

/** What a key types on a default layer: its symbol, or its tap's. */
function typedOn(b: Binding | undefined): string | undefined {
  if (b?.kind === 'hold_tap') return typedOn(b.tap);
  return b?.kind === 'kp' ? b.symbol : undefined;
}

/** Where each symbol of the default layers is typed: layer and key, every key that types it. */
function symbolKeys(layers: readonly { id: string; bindings: Record<string, Binding> }[]) {
  const out = new Map<string, { layer: string; key: string }[]>();
  for (const l of layers) {
    if (!DEFAULT_LAYER_ID_LIST.includes(l.id)) continue;
    for (const [key, b] of Object.entries(l.bindings)) {
      const s = typedOn(b);
      if (s === undefined || s === ' ') continue;
      out.set(s, [...(out.get(s) ?? []), { layer: l.id, key }]);
    }
  }
  return out;
}

/** The default layers' symbols but their letters: each is typed by a `kp` of its own. */
const OWN_KP = new Set(defaultLayerSymbols().filter((c) => !/\p{L}/u.test(c)));

/**
 * Where a layer types a symbol other than by its own `kp`: a macro or a Unicode key that types one
 * of `OWN_KP`, or the Shift half of another key, a `shifted` (a key's, or a dead key's), a
 * `shiftedSymbol` (a Unicode key's) or a mod morph; anywhere in a binding, its tap and hold
 * included. Each as its layer, key and what it carries.
 */
function notOwnKp(layers: readonly { id: string; bindings: Record<string, Binding> }[]) {
  const out: string[] = [];
  const walk = (at: string, value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    const b = value as { kind?: unknown; symbols?: unknown; symbol?: unknown };
    const types = b.kind === 'macro' ? b.symbols : b.kind === 'unicode' ? b.symbol : undefined;
    if (typeof types === 'string' && OWN_KP.has(types)) out.push(`${at} ${b.kind} ${types}`);
    for (const [field, inner] of Object.entries(value)) {
      if (field === 'shifted' || field === 'shiftedSymbol') out.push(`${at} ${field} ${inner}`);
      else if (field === 'kind' && inner === 'mod_morph') out.push(`${at} mod_morph`);
      else walk(at, inner);
    }
  };
  for (const l of layers)
    for (const [key, b] of Object.entries(l.bindings)) walk(`${l.id} ${key}`, b);
  return out;
}

/**
 * Whether two finger keys of one hand are neighbours: in a row, or, unless `inRow`, in a column.
 */
function sideBySide(
  geometry: ReturnType<typeof getGeometryPreset>,
  a: string,
  b: string,
  inRow = false,
) {
  const ka = geometry.keys.find((k) => k.id === a);
  const kb = geometry.keys.find((k) => k.id === b);
  if (!ka || !kb || ka.thumb || kb.thumb || ka.hand !== kb.hand) return false;
  if (inRow && ka.row !== kb.row) return false;
  return Math.abs(ka.col - kb.col) + Math.abs(ka.row - kb.row) === 1;
}

/**
 * Each pair's halves: on one layer, side by side, else what is wrong. Extras puts a pair in a row.
 */
function pairsApart(
  geometry: ReturnType<typeof getGeometryPreset>,
  layers: readonly { id: string; bindings: Record<string, Binding> }[],
) {
  const at = symbolKeys(layers);
  const apart: string[] = [];
  for (const [a, b] of SYMBOL_PAIRS) {
    const together = (at.get(a) ?? []).some((x) =>
      (at.get(b) ?? []).some(
        (y) =>
          x.layer === y.layer &&
          sideBySide(geometry, x.key, y.key, x.layer === DEFAULT_LAYER_IDS.extras),
      ),
    );
    if (!together) apart.push(`${a}${b}`);
  }
  return apart;
}

/** cyanophage's Effort for a finger key, as the Effort rule charges it. */
function effortOf(geometry: ReturnType<typeof getGeometryPreset>, id: string): number {
  const grid = [
    [5, 3, 2, 1, 2, 7],
    [5, 1, 0, 0, 0, 5],
    [7, 3, 2, 2, 1, 8],
  ];
  const k = geometry.keys.find((x) => x.id === id);
  return k && !k.thumb ? grid[Math.max(0, k.row)][k.col] : Number.POSITIVE_INFINITY;
}

describe('symbol pairs share a layer, side by side', () => {
  it('are the brackets and the look-alikes, past the three the keymap keeps apart', () => {
    expect(SYMBOL_PAIRS.map((p) => p.join('')).sort()).toEqual(
      ['()', '[]', '{}', '<>', '«»', ':;', '¿?', '¡!'].sort(),
    );
    // Magic Romak's keymap has `\` on Numbers and `/` on Symbols, and `+` between `-` and `_`.
    expect(CORE_SPLIT_PAIRS.map((p) => p.join(''))).toEqual(['/\\', '-_', '+=']);
    const keyOf = (s: string) =>
      [...Object.entries(NUMBERS_CORE), ...Object.entries(SYMBOLS_CORE)].find(
        ([, x]) => x === s,
      )?.[0];
    const g = getGeometryPreset('1333+2');
    for (const [a, b] of CORE_SPLIT_PAIRS)
      expect([a, b, sideBySide(g, keyOf(a) ?? '', keyOf(b) ?? '')]).toEqual([a, b, false]);
  });

  for (const preset of GEOMETRY_PRESET_IDS) {
    it(`${preset}: every pair together, and every symbol on one key`, () => {
      const geometry = getGeometryPreset(preset);
      const { layers } = defaultLayers(geometry);
      expect(pairsApart(geometry, layers)).toEqual([]);
      const twice = [...symbolKeys(layers)].filter(([, at]) => at.length > 1).map(([s]) => s);
      expect(twice).toEqual([]);
      // Each its own `kp`: no macro's or Unicode key's, none the Shift half of another (AGENTS.md,
      // Default layers).
      expect(notOwnKp(layers)).toEqual([]);
      for (const l of layers)
        expect([l.id, Object.keys(l.bindings).filter((id) => id !== '*').length <= 34]).toEqual([
          l.id,
          true,
        ]);
    });
  }

  // A layout with layers of its own keeps them as they are: Magic Romak's Symbols splits `; :`,
  // `? ¿` and `! ¡`, and has no `« »`. Only one with the default layers is held to the rule.
  for (const layout of BUNDLED_LAYOUTS.filter(hasDefaultLayers)) {
    it(`${layout.name}: every pair together`, () => {
      const preset = 'preset' in layout.geometry ? layout.geometry.preset : '';
      expect(pairsApart(getGeometryPreset(preset), layout.layers)).toEqual([]);
    });
  }

  it('move to Extras whole when one half has no key: ¿ and ¡ take ? and ! with them', () => {
    const d = defaultLayers(getGeometryPreset('1333+2'));
    const sym = d.layers.find((l) => l.id === 'sym')?.bindings ?? {};
    const extras = d.layers.find((l) => l.id === 'extras')?.bindings ?? {};
    const on = (layer: Record<string, Binding>) =>
      Object.values(layer).map(typedOn).filter(Boolean);
    for (const s of [...'¿?¡!:;«»']) {
      expect([s, on(extras).includes(s)]).toEqual([s, true]);
      expect([s, on(sym).includes(s)]).toEqual([s, false]);
    }
  });
});

describe('Extras starts on the prime keys', () => {
  it('ranks the keys by Effort, the home row first among keys that cost the same', () => {
    for (const preset of GEOMETRY_PRESET_IDS) {
      const geometry = getGeometryPreset(preset);
      const ranked = primeKeys(geometry);
      expect(ranked.length).toBe(geometry.keys.filter((k) => !k.thumb).length);
      for (let i = 1; i < ranked.length; i++) {
        const [a, b] = [ranked[i - 1], ranked[i]];
        const [ca, cb] = [effortOf(geometry, a), effortOf(geometry, b)];
        expect([a, b, ca <= cb]).toEqual([a, b, true]);
        if (ca === cb && b[1] === 'H') expect([a, b, a[1]]).toEqual([a, b, 'H']);
      }
    }
    // Then the right hand first, inner column first; and among equal costs, top before bottom.
    expect(primeKeys(getGeometryPreset('1333+2')).slice(0, 12)).toEqual([
      ...['RHI', 'RHM', 'RHR', 'LHI', 'LHM', 'LHR'],
      ...['RHP', 'LHP', 'RTM', 'LTM', 'RBI', 'LBI'],
    ]);
  });

  for (const preset of GEOMETRY_PRESET_IDS) {
    const geometry = getGeometryPreset(preset);
    const extras = defaultLayers(geometry).layers.find((l) => l.id === 'extras')?.bindings;
    if (!extras) continue;
    it(`${preset}: the most used symbols on the cheapest keys, the accents after them`, () => {
      const ordered = EXTRAS_ORDER.flat();
      const symbols = Object.entries(extras).filter(([, b]) => ordered.includes(typedOn(b) ?? ''));
      const first = ordered.find((s) => symbols.some(([, b]) => typedOn(b) === s));
      const firstKey = symbols.find(([, b]) => typedOn(b) === first)?.[0] ?? '';
      // The most used of them on the home row, on a key that costs nothing.
      expect([first, firstKey[1], effortOf(geometry, firstKey)]).toEqual([first, 'H', 0]);
      // No finger key left to the accents, or empty, costs less than one with a symbol.
      const symbolCost = Math.max(
        ...symbols.filter(([id]) => !/\d/.test(id)).map(([id]) => effortOf(geometry, id)),
      );
      const symbolIds = new Set(symbols.map(([id]) => id));
      const cheaper = primeKeys(geometry).filter(
        (id) => !symbolIds.has(id) && effortOf(geometry, id) < symbolCost,
      );
      expect(cheaper).toEqual([]);
    });
  }
});

describe('layers that type nothing', () => {
  // No bundled layout has a layer of functions, media or macros: a key or a combo on each of its
  // layers types something.
  const types = (b: Binding | undefined): boolean => {
    switch (b?.kind) {
      case 'kp':
        return !!b.symbol;
      case 'macro':
      case 'dead_key':
      case 'unicode':
      case 'key_repeat':
      case 'adaptive':
        return true;
      case 'hold_tap':
      case 'lt':
        return types(b.tap);
      case 'mod_morph':
        return types(b.default) || types(b.morphed);
      case 'layer_morph':
        return types(b.active) || types(b.inactive);
      case 'tap_dance':
        return b.bindings.some(types);
      default:
        return false;
    }
  };
  it.each(BUNDLED_LAYOUTS.map((l) => [l.id, l] as const))('%s has none', (_id, layout) => {
    for (const l of layout.layers) {
      const onCombos = (layout.combos ?? []).some(
        (c) => (!c.layers || c.layers.includes(l.id)) && types(c.binding),
      );
      expect(Object.values(l.bindings).some(types) || onCombos, l.id).toBe(true);
    }
  });
});

describe('thumbs that only hold', () => {
  // Drawn as every other tap-hold is: what the thumb holds along its bottom, nothing above it.
  it.each(BUNDLED_LAYOUTS.map((l) => [l.id, l] as const))(
    '%s holds with a tap-hold that taps nothing, never with a bare hold',
    (_id, layout) => {
      const geometry = getGeometryPreset((layout.geometry as { preset: string }).preset);
      const thumbs = geometry.keys.filter((k) => k.thumb).map((k) => k.id);
      for (const l of layout.layers)
        for (const id of thumbs) {
          const b = l.bindings[id];
          expect(['mo', 'mod'], `${l.id} ${id}`).not.toContain(b?.kind);
          // Nor is a tap-hold's tap transparent: it taps nothing.
          if (b?.kind === 'hold_tap' || b?.kind === 'lt')
            expect(b.tap.kind, `${l.id} ${id}`).not.toBe('trans');
        }
      expect(defaultLayers(geometry).base.R0 ?? { kind: 'hold_tap' }).toMatchObject({
        kind: 'hold_tap',
      });
    },
  );
});

describe('keys the analysis does not simulate', () => {
  const base = (id: string) => bundledLayout(id)?.layers[0].bindings ?? {};
  const trans: Binding = { kind: 'trans' };
  const nothing: Binding = { kind: 'none' };

  it("are transparent, as a key left unset is: T-34's Shortcuts, Escape, Enter, Tab", () => {
    expect(base('t-34').L1).toEqual(trans);
    expect(base('magic-sturdy').R1).toEqual(trans);
    expect([base('caksoylar').L1, base('caksoylar').R1]).toEqual([trans, trans]);
    expect(base('enthium').R1).toEqual(trans);
  });

  it('tap nothing under a hold: Backspace and Tab held for Numbers', () => {
    for (const id of ['hands-down-gold', 'enthium'])
      expect(base(id).L1).toEqual({
        kind: 'hold_tap',
        tap: nothing,
        hold: { kind: 'mo', layer: 'num' },
      });
  });
});
