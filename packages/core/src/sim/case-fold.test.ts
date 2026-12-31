import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { producibleSymbols } from '../lang/coverage.js';
import { compileLayout } from '../layout/compile.js';
import { legend } from '../layout/labels.js';
import type { Binding, Layout, Mod } from '../layout/types.js';
import { enumerateProducers } from './producers.js';
import { explain, reliedPairs, simulate, withReliedPairs } from './resolver.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
const sticky = (mod: Mod): Binding => ({ kind: 'sk', mod });
const options = { caseMode: 'fold' as const, crossWord: 'reset' as const };

function board(bindings: Record<string, Binding>, modifier = sticky('LSHIFT')): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Case folding',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [{ id: 'base', bindings: { L0: kp(' '), R1: modifier, LHM: kp('a'), ...bindings } }],
  };
}

function trace(layout: Layout, text: string, caseMode: 'fold' | 'model' = 'fold') {
  const result = explain(compileLayout(layout), text, { ...options, caseMode, softSymbols: [] });
  return {
    ...result,
    out: result.steps.map((s) => s.symbols).join(''),
    keys: result.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key),
  };
}

describe('case folding and physical modifiers', () => {
  it('types an assumed US Shift pair in both case modes', () => {
    const layout = board({ LHP: kp("'") });
    for (const mode of ['fold', 'model'] as const) {
      expect(trace(layout, '"', mode)).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
    }
    expect(producibleSymbols(compileLayout(layout)).has('"')).toBe(true);
    expect(
      producibleSymbols(compileLayout(board({ LHP: kp("'") }, { kind: 'none' }))).has('"'),
    ).toBe(false);
  });

  it('does not draw the assumed Shift pair on the board', () => {
    const compiled = compileLayout(board({ LHP: kp("'") }));
    const binding = compiled.layers[0].bindings[compiled.keyIndex.get('LHP') as number];
    expect(binding).toEqual(kp("'"));
    expect(legend(compiled, binding).shifted).toBeNull();
  });

  it('names the pairs a layout relies on: those no way of its own types', () => {
    const pairs = reliedPairs(compileLayout(board({ LHP: kp("'"), RHR: kp('!') })));
    expect(pairs.get("'")).toBe('"');
    expect(pairs.has('1')).toBe(false);
    expect(reliedPairs(compileLayout(board({}, { kind: 'none' }))).size).toBe(0);
  });

  it('withReliedPairs leaves only the pairs the analysis presses', () => {
    const compiled = compileLayout(board({ LHP: kp("'"), RHR: kp('"') }));
    const bySymbol = enumerateProducers(withReliedPairs(compiled), 'model').bySymbol;
    expect(bySymbol.get('"')).toHaveLength(1);
  });

  it('keeps the pair where the only other way needs a modifier no Shift key gives', () => {
    for (const mods of [['RSHIFT'], ['LGUI']] as const) {
      const layout = board({
        LHP: kp("'"),
        LHR: { kind: 'mod_morph', mods: [...mods], default: kp('x'), morphed: kp('"') },
      });
      expect(trace(layout, '"'), mods[0]).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
    }
  });

  it('counts a layer a conditional layer turns on as reached', () => {
    const layout = board({
      LHP: kp("'"),
      L1: { kind: 'mo', layer: 'one' },
      R0: { kind: 'mo', layer: 'two' },
    });
    layout.layers.push(
      { id: 'one', bindings: {} },
      { id: 'two', bindings: {} },
      { id: 'both', bindings: { RHI: kp('"') } },
    );
    layout.conditionalLayers = [{ if: ['one', 'two'], then: 'both' }];
    expect(reliedPairs(compileLayout(layout)).has("'")).toBe(false);
  });

  it('does not assume US pairs for keycode hosts or caps word alone', () => {
    for (const hostLocale of ['us', 'us-intl', 'abnt2'] as const) {
      const layout = board({ LHP: kp("'") });
      layout.hostLocale = hostLocale;
      expect(producibleSymbols(compileLayout(layout)).has('"')).toBe(false);
    }
    const layout = board({ LHP: kp("'") }, { kind: 'caps_word' });
    expect(producibleSymbols(compileLayout(layout)).has('"')).toBe(false);
  });

  it('assumes a Shift pair for the tap of a hold-tap', () => {
    const layout = board({
      LHP: { kind: 'hold_tap', tap: kp("'"), hold: { kind: 'mod', mod: 'LCTRL' } },
    });
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
  });

  it('assumes a Shift pair for the hold of a hold-tap', () => {
    const layout = board({ LHP: { kind: 'hold_tap', tap: kp('x'), hold: kp("'") } });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('uses an assumed pair when an authored adaptive branch does not apply', () => {
    const layout = board({
      LHP: kp("'"),
      LHR: {
        kind: 'adaptive',
        default: kp('z'),
        triggers: [{ afterAny: ['x'], binding: kp('"') }],
      },
      LHI: kp('y'),
    });
    expect(trace(layout, 'y"').out).toBe('y"');
  });

  it('types an authored way however cheap the assumed pair is', () => {
    const layout = board({ LHP: kp("'"), RHR: { kind: 'sl', layer: 'far' } });
    layout.layers.push(
      { id: 'far', bindings: { RHI: { kind: 'sl', layer: 'further' } } },
      { id: 'further', bindings: { RHM: kp('"') } },
    );
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['RHR', 'RHI', 'RHM'] });
  });

  it('uses the repeat key before an assumed pair, whatever the doubled-letter rule tries first', () => {
    const layout = board({ LHP: kp("'"), RHI: { kind: 'key_repeat' } });
    layout.typingRules = { doubledLetters: [{ way: 'tapTwice' }, { way: 'repeatKey' }] };
    expect(trace(layout, '""')).toMatchObject({ out: '""', keys: ['R1', 'LHP', 'RHI'] });
  });

  /** A `"` the layout types only after `x`, which leaves the pair to every other place. */
  const afterX: Binding = {
    kind: 'adaptive',
    default: kp('z'),
    triggers: [{ afterAny: ['x'], binding: kp('"') }],
  };

  it('keeps an assumed pair last under a typing path that does not name it', () => {
    const layout = board({ LHP: kp("'"), LHR: afterX, RHR: kp('x') });
    layout.typingPaths = { '"': [{ producer: 'adaptive:base/LHR#t0' }] };
    expect(trace(layout, 'x"').keys).toEqual(['RHR', 'LHR']);
    expect(trace(layout, '"').keys).toEqual(['R1', 'LHP']);
    layout.typingPaths = { '"': [{ producer: 'direct:base/LHP#shifted' }] };
    expect(trace(layout, 'x"').keys).toEqual(['RHR', 'R1', 'LHP']);
  });

  it('lists an assumed producer after every authored one', () => {
    const layout = board({ LHP: kp("'"), LHR: afterX });
    const list = enumerateProducers(compileLayout(layout), 'model').bySymbol.get('"') ?? [];
    expect(list.map((p) => p.id)).toEqual(['adaptive:base/LHR#t0', 'direct:base/LHP#shifted']);
  });

  it('leaves Shift with a key as it is where another way always types the character', () => {
    const layout = board({
      LHP: kp("'"),
      RHR: kp('"'),
    });
    expect(reliedPairs(compileLayout(layout)).has("'")).toBe(false);
    expect(trace(layout, "'").keys).toEqual(['LHP']);
  });

  it('prefers an authored macro over an assumed Shift pair', () => {
    const layout = board({ LHP: kp("'"), RHR: { kind: 'macro', symbols: '"' } });
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['RHR'] });
  });

  it('prefers an authored symbol on another layer over an assumed Shift pair', () => {
    const layout = board({ LHP: kp("'"), RHR: { kind: 'sl', layer: 'up' } });
    layout.layers.push({ id: 'up', bindings: { '*': { kind: 'trans' }, RHI: kp('"') } });
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['RHR', 'RHI'] });
  });

  it('assumes a pair when an authored key is on an unreachable layer', () => {
    const layout = board({ LHP: kp("'") });
    layout.layers.push({ id: 'up', bindings: { RHI: kp('"') } });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes a pair when an authored macro is on an unreachable layer', () => {
    const layout = board({ LHP: kp("'") });
    layout.layers.push({ id: 'up', bindings: { RHI: { kind: 'macro', symbols: '"' } } });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes the pair when the layer comes on only by a way the planner cannot press', () => {
    const withUp = (
      extra: (layout: Layout) => void,
      up: Record<string, Binding> = { RHI: kp('"') },
    ): Layout => {
      const layout = board({ LHP: kp("'") });
      extra(layout);
      layout.layers.push({ id: 'up', bindings: up });
      return layout;
    };
    const cases: readonly [string, Layout][] = [
      [
        'a command combo',
        withUp((l) => {
          l.combos = [
            {
              id: 'c',
              keys: ['LHR', 'LHI'],
              binding: { kind: 'sl', layer: 'up' },
              role: 'command',
            },
          ];
        }),
      ],
      [
        'an adaptive branch',
        withUp((l) => {
          l.layers[0].bindings.LHR = {
            kind: 'adaptive',
            default: kp('x'),
            triggers: [{ afterAny: ['a'], binding: { kind: 'sl', layer: 'up' } }],
          };
        }),
      ],
      [
        'a mod-morph needing a modifier no Shift gives',
        withUp((l) => {
          l.layers[0].bindings.LHR = {
            kind: 'mod_morph',
            mods: ['LGUI'],
            default: kp('x'),
            morphed: { kind: 'sl', layer: 'up' },
          };
        }),
      ],
      [
        'a macro',
        withUp((l) => {
          l.layers[0].bindings.LHR = { kind: 'macro', steps: [{ kind: 'sl', layer: 'up' }] };
        }),
      ],
      [
        'an auto layer',
        withUp((l) => {
          l.layers[0].bindings.LHR = { kind: 'auto_layer', layer: 'up' };
        }),
      ],
      [
        "a sentence morph's pending part",
        withUp((l) => {
          l.layers[0].bindings.LHR = {
            kind: 'sentence_morph',
            default: kp('x'),
            pending: { kind: 'sl', layer: 'up' },
          };
        }),
      ],
      [
        'a hold whose layer key is the held key itself',
        withUp(
          (l) => {
            l.layers[0].bindings.LHR = { kind: 'mo', layer: 'up' };
          },
          { LHR: kp('"') },
        ),
      ],
    ];
    for (const [name, layout] of cases) {
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, '"', mode).out, name).toBe('"');
      }
    }
  });

  it('keeps the pair where the planner cannot press the authored way', () => {
    const cases: readonly [string, Layout][] = [
      [
        'a hold onto a layer below the one that must stay held',
        (() => {
          const layout = board({ LHP: kp("'"), LHR: { kind: 'mo', layer: 'mid' } });
          layout.layers.push(
            { id: 'up', bindings: { RHI: kp('"') } },
            { id: 'mid', bindings: { LHI: { kind: 'mo', layer: 'up' }, RHI: kp('x') } },
          );
          return layout;
        })(),
      ],
      [
        'an auto layer the activator names',
        (() => {
          const layout = board({ LHP: kp("'"), LHR: { kind: 'auto_layer', layer: 'up' } });
          layout.layers.push({ id: 'up', bindings: { RHI: kp('"') } });
          layout.activators = { up: [{ via: 'key:base/LHR' }] };
          return layout;
        })(),
      ],
      [
        'a plain key the layout declares as an activator',
        (() => {
          const layout = board({ LHP: kp("'"), LHR: kp('x') });
          layout.layers.push({ id: 'up', bindings: { RHI: kp('"') } });
          layout.activators = { up: [{ via: 'key:base/LHR' }] };
          return layout;
        })(),
      ],
      [
        'a declared macro that needs a held layer on top',
        (() => {
          const layout = board({
            LHP: kp("'"),
            LHR: { kind: 'mo', layer: 'other' },
            LHI: { kind: 'macro', steps: [{ kind: 'sl', layer: 'up' }] },
          });
          layout.layers.push(
            { id: 'other', bindings: {} },
            { id: 'up', bindings: { RHI: kp('"') } },
          );
          layout.activators = { up: [{ via: 'key:base/LHI', from: 'other' }] };
          return layout;
        })(),
      ],
      [
        'a conditional layer whose condition needs a hold through another layer',
        (() => {
          const layout = board({
            LHP: kp("'"),
            LHR: { kind: 'mo', layer: 'a' },
            RHR: { kind: 'sl', layer: 'one' },
          });
          layout.layers.push(
            { id: 'one', bindings: { LHR: { kind: 'mo', layer: 'b' } } },
            { id: 'a', bindings: {} },
            { id: 'b', bindings: {} },
            { id: 't', bindings: { RHI: kp('"') } },
          );
          layout.conditionalLayers = [{ if: ['a', 'b'], then: 't' }];
          return layout;
        })(),
      ],
      [
        'the shifted half of a hold-tap tap with no Shift key of its own',
        board(
          {
            LHR: kp("'"),
            LHP: {
              kind: 'hold_tap',
              tap: { kind: 'kp', symbol: 'x', shifted: '"' },
              hold: { kind: 'mod', mod: 'LSHIFT' },
            },
          },
          { kind: 'none' },
        ),
      ],
      [
        'a Shift held on a key that is not the one that types the pair',
        board(
          { LHR: kp("'"), R0: { kind: 'kp', symbol: 'x', shifted: '"' } },
          { kind: 'mod', mod: 'LSHIFT' },
        ),
      ],
    ];
    for (const [name, layout] of cases) {
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, '"', mode).out, name).toBe('"');
      }
      expect(reliedPairs(compileLayout(layout)).get("'"), name).toBe('"');
    }
  });

  it('drops the pair for the ways a layer comes on that the planner can press', () => {
    const withUp = (lhr: Binding): Layout => {
      const layout = board({ LHP: kp("'"), LHR: lhr });
      layout.layers.push({ id: 'up', bindings: { RHI: kp('"') } });
      return layout;
    };
    const pressable: readonly [string, Layout][] = [
      ['mo', withUp({ kind: 'mo', layer: 'up' })],
      ['sl', withUp({ kind: 'sl', layer: 'up' })],
      ['tog', withUp({ kind: 'tog', layer: 'up' })],
      ['to', withUp({ kind: 'to', layer: 'up' })],
      ['lt', withUp({ kind: 'lt', tap: kp('x'), layer: 'up' })],
      [
        'a typing combo holding it',
        (() => {
          const layout = withUp(kp('x'));
          layout.combos = [{ id: 'c', keys: ['LHR', 'LHI'], binding: { kind: 'sl', layer: 'up' } }];
          return layout;
        })(),
      ],
    ];
    for (const [name, layout] of pressable) {
      expect(reliedPairs(compileLayout(layout)).has("'"), name).toBe(false);
      expect(trace(layout, '"').out, name).toBe('"');
    }
    const declared = withUp({ kind: 'macro', steps: [{ kind: 'sl', layer: 'up' }] });
    declared.activators = { up: [{ via: 'key:base/LHR' }] };
    expect(reliedPairs(compileLayout(declared)).has("'")).toBe(false);
  });

  it('keeps a later way that holds fewer keys than the first found', () => {
    const layout = board({
      LHP: kp("'"),
      LHR: { kind: 'mo', layer: 'up' },
      RHR: { kind: 'sl', layer: 'mid' },
    });
    layout.layers.push(
      { id: 'up', bindings: { LHR: kp('"') } },
      { id: 'mid', bindings: { RHI: { kind: 'sl', layer: 'up' } } },
    );
    expect(reliedPairs(compileLayout(layout)).has("'")).toBe(false);
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['RHR', 'RHI', 'LHR'] });
  });

  it('assumes a pair when layers only reach each other', () => {
    const layout = board({ LHP: kp("'") });
    layout.layers.push(
      { id: 'up', bindings: { RHI: kp('"'), LHR: { kind: 'mo', layer: 'other' } } },
      { id: 'other', bindings: { LHR: { kind: 'mo', layer: 'up' } } },
    );
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes a pair when an authored combo fires only on an unreachable layer', () => {
    const layout = board({ LHP: kp("'") });
    layout.layers.push({ id: 'up', bindings: {} });
    layout.combos = [{ id: 'quote', keys: ['LHR', 'LHM'], binding: kp('"'), layers: ['up'] }];
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes a pair when an authored output needs an unreachable morph layer', () => {
    const layout = board({
      LHP: kp("'"),
      LHR: { kind: 'layer_morph', layers: ['up'], inactive: kp('x'), active: kp('"') },
    });
    layout.layers.push({ id: 'up', bindings: {} });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes a pair when the only authored character is on a blocked thumb', () => {
    const layout = board({
      LHP: kp("'"),
      L0: { kind: 'hold_tap', tap: kp(' '), hold: { kind: 'mo', layer: 'up' } },
    });
    layout.layers.push({ id: 'up', bindings: { L1: kp('"') } });
    const compiled = compileLayout(layout);
    expect(producibleSymbols(compiled).has('"')).toBe(true);
    expect(trace(layout, '"').out).toBe('"');
  });

  it('assumes no pair from a Shift held with another modifier, which types no capital', () => {
    const layout = board({ LHP: kp("'") }, { kind: 'mod', mod: 'LCTRL', also: ['LSHIFT'] });
    expect(producibleSymbols(compileLayout(layout)).has('"')).toBe(false);
    expect(trace(layout, '"').out).toBe('');
  });

  it('assumes no pair for a Shift only inside a macro', () => {
    const layout = board(
      { LHP: kp("'") },
      { kind: 'macro', steps: [sticky('LSHIFT'), { kind: 'kp', symbol: 'a' }] },
    );
    expect(producibleSymbols(compileLayout(layout)).has('"')).toBe(false);
  });

  it('assumes a pair for a Shift held in a home row mod', () => {
    const layout = board(
      {
        LHP: kp("'"),
        RHI: { kind: 'hold_tap', tap: kp('x'), hold: { kind: 'mod', mod: 'LSHIFT' } },
      },
      { kind: 'none' },
    );
    expect(trace(layout, '"').out).toBe('"');
  });

  it('can use an assumed Shift pair on a typing combo', () => {
    const layout = board({});
    layout.combos = [{ id: 'quote', keys: ['LHP', 'LHR'], binding: kp("'") }];
    expect(trace(layout, '"').out).toBe('"');
  });

  it('types every US digit and mark Shift pair', () => {
    for (const [plain, shifted] of [
      ...Array.from("1234567890-=[]\\;'`,./").map((plain, i) => [
        plain,
        Array.from('!@#$%^&*()_+{}|:"~<>?')[i],
      ]),
    ]) {
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(board({ LHP: kp(plain) }), shifted, mode).out, `${plain} ${mode}`).toBe(
          shifted,
        );
      }
    }
  });

  it('types an assumed pair through an adaptive key', () => {
    const layout = board({ LHP: { kind: 'adaptive', default: kp("'") } });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('types an assumed pair through an adaptive branch', () => {
    const layout = board({
      LHP: {
        kind: 'adaptive',
        default: kp('x'),
        triggers: [{ afterAny: ['a'], binding: kp("'") }],
      },
    });
    expect(trace(layout, 'a"').out).toBe('a"');
  });

  it('types an assumed pair through a tap dance', () => {
    const layout = board({ LHP: { kind: 'tap_dance', bindings: [kp("'")] } });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('types an assumed pair through a layer morph', () => {
    const layout = board({
      LHP: { kind: 'layer_morph', layers: ['up'], inactive: kp("'"), active: kp('x') },
    });
    layout.layers.push({ id: 'up', bindings: {} });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('types an assumed pair through a sentence morph', () => {
    const layout = board({
      LHP: { kind: 'sentence_morph', default: kp("'"), pending: kp('x') },
    });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('types an assumed pair through a non-Shift morph', () => {
    const layout = board({
      LHP: { kind: 'mod_morph', mods: ['LALT'], default: kp('a'), morphed: kp("'") },
      RHR: sticky('LALT'),
    });
    expect(trace(layout, '"').out).toBe('"');
  });

  it('keeps the other Shift available when a morph names one Shift', () => {
    const layout = board(
      {
        LHP: { kind: 'mod_morph', mods: ['LSHIFT'], default: kp(','), morphed: kp('?') },
      },
      sticky('RSHIFT'),
    );
    expect(trace(layout, '<')).toMatchObject({ out: '<', keys: ['R1', 'LHP'] });
  });

  it('does not assume a US pair on the Shift side used by a morph', () => {
    const layout = board(
      {
        LHP: { kind: 'mod_morph', mods: ['LSHIFT'], default: kp(','), morphed: kp('?') },
      },
      sticky('LSHIFT'),
    );
    expect(trace(layout, '?').out).toBe('?');
    expect(trace(layout, '<').out).toBe('');
  });

  it('assumes nothing in the changed part of a Shift morph, even with Shift kept', () => {
    const layout = board({
      LHP: {
        kind: 'mod_morph',
        mods: ['LSHIFT'],
        keepMods: ['LSHIFT'],
        default: kp(','),
        morphed: kp(';'),
      },
    });
    expect(trace(layout, ';').out).toBe(';');
    expect(trace(layout, ':').out).toBe('');
    expect(producibleSymbols(compileLayout(layout)).has(':')).toBe(false);
  });

  it('types the assumed pair in a macro that arms Shift for the step', () => {
    const layout = board(
      { LHP: { kind: 'macro', steps: [sticky('LSHIFT'), { kind: 'kp', symbol: "'" }] } },
      { kind: 'none' },
    );
    layout.layers[0].bindings.RHP = { kind: 'mod', mod: 'RSHIFT' };
    const compiled = compileLayout(layout);
    expect(trace(layout, '"')).toMatchObject({ out: '"', keys: ['LHP'] });
    expect(producibleSymbols(compiled).has('"')).toBe(true);
  });

  it('never gives the US pair on a morph key, with a held Shift either', () => {
    const layout = board(
      { LHP: { kind: 'mod_morph', mods: ['LSHIFT'], default: kp(','), morphed: kp('?') } },
      { kind: 'mod', mod: 'LSHIFT' },
    );
    expect(trace(layout, '?').out).toBe('?');
    expect(trace(layout, '<').out).toBe('');
  });

  it('does not assume a pair when the shifted symbol is the same', () => {
    const layout = board({ LHP: { kind: 'kp', symbol: ',', shifted: ',' } });
    expect(trace(layout, '<').out).toBe('');
    expect(producibleSymbols(compileLayout(layout)).has('<')).toBe(false);
  });

  it('respects authored Shifted symbols with held or one-shot Shift', () => {
    for (const mod of [sticky('LSHIFT'), { kind: 'mod', mod: 'LSHIFT' } as const]) {
      const layout = board({ LHP: { kind: 'kp', symbol: ',', shifted: '?' } }, mod);
      expect(trace(layout, '?').out).toBe('?');
      expect(trace(layout, '<').out).toBe('');
    }
  });

  const shifted: Record<string, Binding> = {
    LHP: { kind: 'kp', symbol: '1', shifted: '!' },
    LHR: { kind: 'kp', symbol: '2', shifted: '@' },
    LHI: { kind: 'kp', symbol: ';', shifted: ':' },
    RHI: { kind: 'unicode', symbol: '€', shiftedSymbol: '£' },
    RHM: { kind: 'kp', symbol: 'x', shifted: 'q' },
  };

  it('types distinct shifted outputs with sticky or held Shift and folds ordinary capitals', () => {
    for (const modifier of [sticky('RSHIFT'), { kind: 'mod', mod: 'LSHIFT' } as const]) {
      const t = trace(board(shifted, modifier), 'A!@:£q');
      expect(t.out).toBe('a!@:£q');
      expect(t.keys).toEqual([
        'LHM',
        'R1',
        'LHP',
        'R1',
        'LHR',
        'R1',
        'LHI',
        'R1',
        'RHI',
        'R1',
        'RHM',
      ]);
      expect(t.presses).toBe(11);
      expect(t.coverage.unproducible.size).toBe(0);
    }
    expect(trace(board(shifted), 'A!', 'model')).toMatchObject({
      out: 'A!',
      keys: ['R1', 'LHM', 'R1', 'LHP'],
    });
  });

  it('does not invent a Shift or count theoretical producers as reachable', () => {
    const layout = board(shifted, { kind: 'none' });
    const t = trace(layout, '!');
    expect(t.out).toBe('');
    expect(t.presses).toBe(0);
    expect(t.coverage.unproducible.get('!')).toBe(1);
    expect(producibleSymbols(compileLayout(layout)).has('!')).toBe(true);
  });

  it('prefers a direct symbol over an extra modifier press', () => {
    const layout = board({ ...shifted, RHR: kp('!') });
    expect(trace(layout, '!')).toMatchObject({ out: '!', keys: ['RHR'] });
  });

  it('rejects explicit uppercase-only outputs, including shifted and macro outputs', () => {
    const layout = board({
      LHP: kp('X'),
      LHR: { kind: 'kp', symbol: 'b', shifted: 'Y' },
      LHI: { kind: 'macro', symbols: 'ZZ' },
    });
    const t = trace(layout, 'XYZ');
    expect(t.out).toBe('');
    expect([...t.coverage.unproducible]).toEqual([
      ['x', 1],
      ['y', 1],
      ['z', 1],
    ]);
    expect(trace(layout, 'XYZZ', 'model').out).toBe('XYZZ');
  });

  it('does not use uppercase-only adaptive context but keeps lowercase context', () => {
    const layout = board({
      LHP: {
        kind: 'adaptive',
        triggers: [
          { afterAny: ['A'], binding: kp('x') },
          { afterAny: ['a'], binding: kp('y') },
        ],
        default: kp('z'),
      },
    });
    expect(trace(layout, 'Ay')).toMatchObject({ out: 'ay', keys: ['LHM', 'LHP'] });
    expect(trace(layout, 'Ax').coverage.unproducible.get('x')).toBe(1);
    expect(trace(layout, 'Ax', 'model').out).toBe('Ax');
  });

  it('types modifier morphs including a nested macro, without treating the wrong Shift as valid', () => {
    const morph = (mod: Mod): Binding => ({
      kind: 'mod_morph',
      mods: [mod],
      default: kp(','),
      morphed: { kind: 'macro', steps: [kp(':'), kp('@')] },
    });
    for (const mod of ['LSHIFT', 'LALT'] as const) {
      const layout = board({ LHP: morph(mod) }, sticky(mod));
      expect(trace(layout, ':@')).toMatchObject({ out: ':@', keys: ['R1', 'LHP'] });
    }
    const wrong = board({ LHP: morph('LSHIFT') }, sticky('RSHIFT'));
    expect(trace(wrong, ':@').out).toBe('');
    wrong.layers[0].bindings.RHR = sticky('LSHIFT');
    expect(trace(wrong, ':@')).toMatchObject({ out: ':@', keys: ['RHR', 'LHP'] });
  });

  it('tries a different modifier when a sticky Shift would capitalize the layer output', () => {
    const layout = board({
      LHP: {
        kind: 'mod_morph',
        mods: ['LSHIFT', 'LALT'],
        default: kp(','),
        morphed: { kind: 'sl', layer: 'up' },
      },
      RHR: sticky('LALT'),
    });
    layout.layers.push({ id: 'up', bindings: { '*': { kind: 'trans' }, RHI: kp('q') } });
    expect(trace(layout, 'q')).toMatchObject({ out: 'q', keys: ['RHR', 'LHP', 'RHI'] });
  });

  it('releases a held activator modifier before typing the lowercase output', () => {
    const layout = board({
      LHP: {
        kind: 'mod_morph',
        mods: ['LSHIFT'],
        default: kp(','),
        morphed: { kind: 'sl', layer: 'up' },
      },
      RHR: { kind: 'mod', mod: 'LSHIFT' },
    });
    layout.layers.push({ id: 'up', bindings: { '*': { kind: 'trans' }, RHI: kp('q') } });
    expect(trace(layout, 'q')).toMatchObject({ out: 'q', keys: ['RHR', 'LHP', 'RHI'] });
    delete layout.layers[0].bindings.RHR;
    expect(trace(layout, 'q').coverage.unproducible.get('q')).toBe(1);
  });

  describe('the assumed pair after every authored way', () => {
    /** A `"` on the base layer that an adaptive key types, but for after `a`. */
    const adaptiveQuote: Binding = {
      kind: 'adaptive',
      default: kp('"'),
      triggers: [{ afterAny: ['a'], binding: kp('z') }],
    };
    const numbered = (reach: Binding): Layout => {
      const layout = board({ LHP: kp("'"), LHR: adaptiveQuote, RHR: reach });
      layout.layers.push({ id: 'num', bindings: { RHI: kp('1'), LHR: kp('2') } });
      return layout;
    };

    it('lets a held or toggled layer go for an authored way', () => {
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(numbered({ kind: 'mo', layer: 'num' }), '1"', mode)).toMatchObject({
          out: '1"',
          keys: ['RHR', 'RHI', 'LHR'],
        });
        expect(trace(numbered({ kind: 'tog', layer: 'num' }), '1"', mode)).toMatchObject({
          out: '1"',
          keys: ['RHR', 'RHI', 'RHR', 'LHR'],
        });
      }
    });

    it('types the pair where the way into the authored layer depends on what was typed', () => {
      const layout = board({
        LHP: kp("'"),
        RHM: kp('x'),
        LHR: {
          kind: 'adaptive',
          default: { kind: 'sl', layer: 'up' },
          triggers: [{ afterAny: ['x'], binding: kp('z') }],
        },
      });
      layout.layers.push({ id: 'up', bindings: { RHI: kp('"') } });
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, 'x"', mode)).toMatchObject({ out: 'x"', keys: ['RHM', 'R1', 'LHP'] });
        expect(trace(layout, '"', mode)).toMatchObject({ out: '"', keys: ['LHR', 'RHI'] });
      }
    });

    it('types the pair where a one-way layer covers the authored key', () => {
      const layout = board({ LHP: kp("'"), LHR: kp('"'), RHR: { kind: 'to', layer: 'up' } });
      layout.layers.push({ id: 'up', bindings: { LHR: kp('x') } });
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, 'x"', mode)).toMatchObject({
          out: 'x"',
          keys: ['RHR', 'LHR', 'R1', 'LHP'],
        });
      }
    });

    it('keeps a layer held for a character only the pair types', () => {
      const layout = board({ LHP: kp("'"), RHR: { kind: 'mo', layer: 'num' } });
      layout.layers.push({ id: 'num', bindings: { RHI: kp('1'), RHM: kp('2') } });
      expect(trace(layout, '1"2')).toMatchObject({
        out: '1"2',
        keys: ['RHR', 'RHI', 'R1', 'LHP', 'RHM'],
      });
    });

    it('brings no pair back for an authored way the typing path turns off', () => {
      const layout = board({ LHP: kp("'"), RHR: kp('"') });
      layout.typingPaths = { '"': [{ producer: 'direct:base/RHR', enabled: false }] };
      expect(trace(layout, '"').out).toBe('');
    });

    /** A `"` typed only after `x`, which no text here reaches. */
    const quoteAfterX: Binding = {
      kind: 'adaptive',
      default: kp('z'),
      triggers: [{ afterAny: ['x'], binding: kp('"') }],
    };
    const held = (): Layout => {
      const layout = board({ LHP: kp("'"), RHR: { kind: 'mo', layer: 'num' } });
      layout.layers.push({ id: 'num', bindings: { RHI: kp('1'), RHM: kp('2') } });
      return layout;
    };

    it('keeps a layer held for the pair where an authored way cannot apply', () => {
      const layout = held();
      layout.layers[0].bindings.LHR = quoteAfterX;
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, '1"2', mode)).toMatchObject({
          out: '1"2',
          keys: ['RHR', 'RHI', 'R1', 'LHP', 'RHM'],
        });
      }
    });

    it('types the pair by a Shift reached only with the layer still held', () => {
      const layout = board(
        { LHP: kp("'"), LHR: quoteAfterX, RHP: { kind: 'mo', layer: 'up' } },
        { kind: 'none' },
      );
      layout.layers.push(
        {
          id: 'up',
          bindings: { RHI: sticky('LSHIFT'), RHM: { kind: 'tog', layer: 'num' } },
        },
        { id: 'num', bindings: { LHI: kp('1'), RHP: kp('2') } },
      );
      for (const mode of ['fold', 'model'] as const) {
        expect(trace(layout, '1"', mode)).toMatchObject({
          out: '1"',
          keys: ['RHP', 'RHM', 'LHI', 'RHI', 'LHP'],
        });
      }
    });

    it('keeps a layer held for the pair where a longer token fails first', () => {
      const layout = held();
      layout.layers.push({ id: 'far', bindings: { LHR: { kind: 'macro', symbols: '"2' } } });
      expect(trace(layout, '1"2')).toMatchObject({
        out: '1"2',
        keys: ['RHR', 'RHI', 'R1', 'LHP', 'RHM'],
      });
    });

    it('lets held layers go for a character neither pass types', () => {
      const layout = held();
      layout.layers.push({ id: 'far', bindings: { RHI: kp(';') } });
      for (const text of ['1:2', '1é2']) {
        expect(trace(layout, text)).toMatchObject({
          out: '12',
          keys: ['RHR', 'RHI', 'RHR', 'RHM'],
        });
      }
    });

    it('leaves a toggled layer for an authored way with another layer held', () => {
      const layout = board({ LHP: kp("'"), LHR: kp('"'), RHP: { kind: 'mo', layer: 'up' } });
      layout.layers.push(
        { id: 'up', bindings: { RHM: { kind: 'tog', layer: 'num' } } },
        { id: 'num', bindings: { LHI: kp('1'), LHR: kp('2') } },
      );
      expect(trace(layout, '1"')).toMatchObject({
        out: '1"',
        keys: ['RHP', 'RHM', 'LHI', 'RHP', 'RHM', 'LHR'],
      });
    });

    describe('where an authored way would press an assumed pair', () => {
      /** `'`, and after `x` a Shift Morph or a Shifted symbol that gives `"`. */
      const quoteKey = (branch: Binding): Binding => ({
        kind: 'adaptive',
        default: kp("'"),
        triggers: [{ afterAny: ['x'], binding: branch }],
      });
      const morph: Binding = {
        kind: 'mod_morph',
        mods: ['LSHIFT', 'RSHIFT'],
        default: kp("'"),
        morphed: kp('"'),
      };
      const numbered = (reach: Binding, branch: Binding = morph): Layout => {
        const layout = board({
          LHP: quoteKey(branch),
          LHR: {
            kind: 'adaptive',
            default: kp('"'),
            triggers: [{ afterAny: ['z'], binding: kp('q') }],
          },
          RHR: reach,
          RHM: kp('x'),
        });
        layout.layers.push({ id: 'num', bindings: { RHI: kp('1'), LHR: kp('2') } });
        return layout;
      };
      const hold: Binding = { kind: 'mo', layer: 'num' };

      it('types the authored key instead', () => {
        const cases: readonly [Layout, string[]][] = [
          [numbered(hold), ['RHR', 'RHI', 'LHR']],
          [numbered(hold, { kind: 'kp', symbol: "'", shifted: '"' }), ['RHR', 'RHI', 'LHR']],
          [numbered({ kind: 'tog', layer: 'num' }), ['RHR', 'RHI', 'RHR', 'LHR']],
          [
            numbered({
              kind: 'macro',
              steps: [
                { kind: 'kp', symbol: '1' },
                { kind: 'sl', layer: 'num' },
              ],
            }),
            ['RHR', 'LHR'],
          ],
        ];
        for (const [layout, keys] of cases) {
          for (const mode of ['fold', 'model'] as const) {
            expect(trace(layout, '1"', mode)).toMatchObject({ out: '1"', keys });
          }
        }
      });

      it('types the pair on its cheapest key, and the branch where it applies', () => {
        const layout = board({ LHP: kp("'"), RHM: kp('x'), RHR: { kind: 'mo', layer: 'up' } });
        layout.layers.push({ id: 'up', bindings: { RHI: quoteKey(morph) } });
        for (const mode of ['fold', 'model'] as const) {
          expect(trace(layout, '"', mode)).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
          expect(trace(layout, 'x"', mode)).toMatchObject({
            out: 'x"',
            keys: ['RHM', 'R1', 'RHR', 'RHI'],
          });
        }
      });

      it('keeps a macro that types the mark with its space', () => {
        const layout = numbered(hold);
        layout.layers[0].bindings.RHI = { kind: 'macro', symbols: '" ' };
        expect(trace(layout, '" a')).toMatchObject({ out: '" a', keys: ['RHI', 'LHM'] });
      });

      it("tells a macro's own Shift from one held or pending outside it", () => {
        /** A `'` typed by a macro, as its steps go. */
        const macroQuote: Binding = { kind: 'macro', steps: [kp("'")] };
        /** The layout's `'` key now a macro. */
        const withMacroQuote = (layout: Layout): Layout => {
          (layout.layers[0].bindings.LHP as Extract<Binding, { kind: 'adaptive' }>).default =
            macroQuote;
          return layout;
        };
        const cases: readonly [Layout, string, string[]][] = [
          [withMacroQuote(numbered(hold)), '1"', ['RHR', 'RHI', 'LHR']],
          [
            withMacroQuote(numbered({ kind: 'tog', layer: 'num' })),
            '1"',
            ['RHR', 'RHI', 'RHR', 'LHR'],
          ],
          [
            withMacroQuote(
              numbered({ kind: 'macro', steps: [kp('1'), { kind: 'sl', layer: 'num' }] }),
            ),
            '1"',
            ['RHR', 'LHR'],
          ],
        ];
        for (const [layout, text, keys] of cases) {
          for (const mode of ['fold', 'model'] as const) {
            expect(trace(layout, text, mode)).toMatchObject({ out: text, keys });
          }
        }

        // A Shift held from outside the macro: the macro's `'` still types the assumed pair `"`.
        const held = board({ LHP: kp("'"), RHM: kp('x'), RHR: { kind: 'mo', layer: 'up' } });
        held.layers.push({ id: 'up', bindings: { RHI: quoteKey(morph) } });
        (held.layers[1].bindings.RHI as Extract<Binding, { kind: 'adaptive' }>).default =
          macroQuote;
        for (const mode of ['fold', 'model'] as const) {
          expect(trace(held, '"', mode)).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
        }

        // A Shift the macro arms itself: its Shift is the macro's own, not the outer one.
        const armed = board({ LHP: { kind: 'macro', steps: [sticky('LSHIFT'), kp("'")] } });
        for (const mode of ['fold', 'model'] as const) {
          expect(trace(armed, '"', mode)).toMatchObject({ out: '"', keys: ['LHP'] });
        }

        // The only `"` way is a macro's `'`, the outer Shift not the macro's: the assumed pair.
        const only = board({ LHP: quoteKey(morph) });
        (only.layers[0].bindings.LHP as Extract<Binding, { kind: 'adaptive' }>).default =
          macroQuote;
        for (const mode of ['fold', 'model'] as const) {
          expect(trace(only, '"', mode)).toMatchObject({ out: '"', keys: ['R1', 'LHP'] });
        }
      });

      it('tries a refused way again where it is the only pair', () => {
        const layout = board({
          LHP: { kind: 'kp', symbol: "'", shifted: 'z' },
          RHI: {
            kind: 'adaptive',
            default: { kind: 'key_repeat' },
            triggers: [{ afterAny: ['x'], binding: { kind: 'kp', symbol: "'", shifted: '"' } }],
          },
          RHM: kp('x'),
        });
        for (const mode of ['fold', 'model'] as const) {
          expect(trace(layout, `'"`, mode)).toMatchObject({
            out: `'"`,
            keys: ['LHP', 'R1', 'RHI'],
          });
        }
      });

      it('forgets a pair typed on a rejected layer key', () => {
        const build = (reach: Binding, modifier?: Binding, extra: Record<string, Binding> = {}) => {
          const layout = board(
            {
              LHI: kp('1'),
              L1: reach,
              RHP: {
                kind: 'adaptive',
                default: reach,
                triggers: [{ afterAny: ['1'], binding: kp('.') }],
              },
              ...extra,
            },
            modifier,
          );
          layout.layers.push({
            id: 'sym',
            bindings: {
              RHI: {
                kind: 'mod_morph',
                mods: ['LSHIFT', 'RSHIFT'],
                default: kp('/'),
                morphed: kp('"'),
              },
            },
          });
          return layout;
        };
        const reaches: readonly [Binding, Binding | undefined, Record<string, Binding>?][] = [
          [{ kind: 'sl', layer: 'sym' }, undefined, {}],
          [{ kind: 'sl', layer: 'sym' }, undefined, { LHP: kp("'") }],
          [{ kind: 'tog', layer: 'sym' }, undefined, {}],
          [{ kind: 'sl', layer: 'sym' }, { kind: 'mod', mod: 'LSHIFT' }, {}],
        ];
        for (const [reach, modifier, extra] of reaches) {
          const layout = build(reach, modifier, extra);
          for (const mode of ['fold', 'model'] as const) {
            expect(trace(layout, '1"', mode)).toMatchObject({
              out: '1"',
              keys: ['LHI', 'R1', 'L1', 'RHI'],
            });
          }
        }
      });
    });
  });

  it('keeps Counts independent and counts actual modifier presses in corpus simulation', () => {
    const compiled = compileLayout(board(shifted));
    const letters = normalizeText('A!@:', options);
    const symbols = normalizeText('A!@:', { ...options, textClass: 'letters+digits+symbols' });
    expect(letters).toBe('a!');
    expect(symbols).toBe('a!@:');
    for (const [stream, count, presses] of [
      [letters, 2, 3],
      [symbols, 4, 7],
    ] as const) {
      const result = simulate(compiled, stream, { ...options, collectEvents: true });
      expect(result.coverage.unproducible.size + result.coverage.softDropped.size).toBe(0);
      expect(result.tables.stats.symbols).toBe(count);
      expect(result.events?.filter((e) => e.kind !== 'hold_release')).toHaveLength(presses);
    }
  });
});
