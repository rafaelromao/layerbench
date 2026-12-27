import { describe, expect, it } from 'vitest';
import { bundledLayout } from '../layouts/index.js';
import { Machine } from '../sim/machine.js';
import { macroSteps } from '../sim/producers.js';
import { compileLayout } from './compile.js';
import { applyEdit } from './edit.js';
import { toCanonicalJson } from './json.js';
import { safeParseLayout } from './schema.js';
import type { Binding, Layout } from './types.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
const magic = bundledLayout('magic-romak') as Layout;
const draft: Layout = {
  format: 'layerbench/layout@1',
  name: 'My draft',
  author: 'Me',
  geometry: { preset: '3x5+3' },
  keys: { space: 'L0' },
  layers: [
    { id: 'base', name: 'Base', bindings: { L0: kp(' '), R0: { kind: 'mo', layer: 'sym' } } },
    { id: 'sym', name: 'Symbols', bindings: { LHI: kp('!') } },
  ],
};

function copy(source: Layout, layers: string[], before = draft) {
  const out = applyEdit(before, { kind: 'importLayers', source, layers });
  if (out.status !== 'landed') throw Error(out.status === 'refused' ? out.message : out.status);
  return out;
}

describe('copying layers from another layout', () => {
  it('appends a base twice with Duplicate’s empty keys, preserving both originals', () => {
    const source: Layout = {
      ...draft,
      name: 'Another',
      layers: [{ id: 'base', name: 'Base', color: 'lime', bindings: { LHM: kp('x') } }],
    };
    const originals = structuredClone([draft, source]);
    const first = copy(source, ['base']);
    const second = copy(source, ['base'], first.layout);
    const [, , a, b] = second.layout.layers;
    expect(a).toMatchObject({
      name: 'Base 2',
      color: 'lime',
      bindings: { '*': { kind: 'none' }, LHM: kp('x') },
    });
    expect(b.name).toBe('Base 3');
    expect(new Set(second.layout.layers.map((l) => l.id)).size).toBe(4);
    expect(second.at.layer).toBe(b.id);
    expect(second.layout).toEqual({ ...draft, layers: [...draft.layers, a, b] });
    expect([draft, source]).toEqual(originals);
  });

  it('refuses unknown selections and dangling targets even in a combo or default, and stops at 32 layers', () => {
    const full = {
      ...draft,
      layers: Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, bindings: {} })),
    };
    const atLimit = copy(draft, ['base', 'sym'], full).layout;
    expect(atLimit.layers).toHaveLength(32);
    const attempt = (source: Layout, layers = ['base'], before = draft) =>
      applyEdit(before, { kind: 'importLayers', source, layers });
    expect(attempt(draft, ['base'], atLimit)).toMatchObject({
      status: 'refused',
      message: expect.stringContaining('32'),
    });
    for (const layers of [[], ['base', 'absent'], ['base', 'base']])
      expect(attempt(draft, layers).status).toBe('refused');
    const binding: Binding = { kind: 'sl', layer: 'missing' };
    expect(attempt({ ...draft, combos: [{ keys: ['L0', 'R0'], binding }] }).status).toBe('refused');
    expect(attempt({ ...draft, layers: [{ id: 'base', bindings: { '*': binding } }] }).status).toBe(
      'refused',
    );
  });

  it('refuses a combined document that exceeds the reader limit even below 32 layers', () => {
    const keys = [...compileLayout(draft).keyIndex.keys()];
    const macro: Binding = { kind: 'macro', steps: Array.from({ length: 20 }, () => kp('a')) };
    const bindings = Object.fromEntries(keys.map((key) => [key, macro]));
    const big = {
      ...draft,
      layers: Array.from({ length: 12 }, (_, i) => ({ id: `large${i}`, bindings })),
    };
    expect(safeParseLayout(toCanonicalJson(big)).ok).toBe(true);
    expect(
      applyEdit(big, {
        kind: 'importLayers',
        source: structuredClone(big),
        layers: big.layers.map((l) => l.id),
      }),
    ).toMatchObject({
      status: 'refused',
      message: expect.stringContaining('50,000'),
    });
    expect(big.layers).toHaveLength(12);
  });

  it('reserves room for the id added by Save at the exact document limit', () => {
    const list = ['a'];
    const source: Layout = {
      ...draft,
      layers: [{ id: 'base', bindings: { L0: { kind: 'caps_word', continueList: list } } }],
    };
    const initial = copy(source, ['base']).layout;
    let count = 0;
    JSON.stringify(toCanonicalJson({ ...initial, id: 'saved' }), (_, value) => {
      if (value !== undefined) count++;
      return value;
    });
    list.push(...Array(50_000 - count).fill('a'));
    const atLimit = copy(source, ['base']).layout;
    expect(atLimit.id).toBeUndefined();
    expect(safeParseLayout(toCanonicalJson({ ...atLimit, id: 'saved' })).ok).toBe(true);
    list.push('a');
    expect(safeParseLayout(toCanonicalJson(source)).ok).toBe(true);
    const result = applyEdit(draft, { kind: 'importLayers', source, layers: ['base'] });
    expect(result.status === 'refused' && result.message).toContain('50,000');
  });

  const numberKey: Binding = { kind: 'kp', keycode: 'N1', symbol: '' };

  function withMacro(steps: Binding[]): Layout {
    return {
      ...draft,
      hostLocale: 'us',
      layers: [{ id: 'base', name: 'Numbers', bindings: { L0: { kind: 'macro', steps } } }],
    };
  }

  function runMacro(layout: Layout, fold = false) {
    const compiled = compileLayout(layout);
    const machine = new Machine(compiled, fold);
    machine.state.persistentMask |= 1 << (layout.layers.length - 1);
    machine.recomputeMask();
    return machine.perform({ type: 'tap', pos: compiled.keyIndex.get('L0')! })[0].symbols;
  }

  function beforeAndAfterSave(result: Layout, fold = false) {
    const saved = safeParseLayout(toCanonicalJson(result));
    if (!saved.ok) throw Error(saved.error);
    return [runMacro(result, fold), runMacro(saved.layout, fold)];
  }

  it('keeps adaptive branches after a keycode, including when the host needs literal outputs', () => {
    const source = withMacro([
      numberKey,
      {
        kind: 'adaptive',
        default: kp('x'),
        triggers: [{ afterAny: ['N1'], binding: kp('y') }],
      },
    ]);
    expect(runMacro(source)).toBe('1y');
    const literal = copy(source, ['base']);
    expect(beforeAndAfterSave(literal.layout)).toEqual(['1y', '1y']);
    expect(literal.at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*adaptive.*N1.*1.*!/i),
    );
    const sameKey = copy(source, ['base'], { ...draft, hostLocale: 'abnt2' });
    expect(beforeAndAfterSave(sameKey.layout)).toEqual(['1y', '1y']);
    expect(sameKey.layout.layers[2].bindings.L0).toEqual(source.layers[0].bindings.L0);
    expect(sameKey.at.imported?.losses).toEqual([]);
  });

  function after(code: string): Binding {
    return {
      kind: 'adaptive',
      default: kp('x'),
      triggers: [{ afterAny: [code], binding: kp('y') }],
    };
  }

  it('names a literal branch that starts matching a converted keycode', () => {
    const source = withMacro([numberKey, after('1')]);
    expect(runMacro(source)).toBe('1x');
    const { layout, at } = copy(source, ['base']);
    expect(beforeAndAfterSave(layout)).toEqual(['1y', '1y']);
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*adaptive branch 1.*1.*N1/),
    );
    expect(copy(withMacro([kp('1'), after('1')]), ['base']).at.imported?.losses).toEqual([]);
    expect(copy(source, ['base'], { ...draft, hostLocale: 'abnt2' }).at.imported?.losses).toEqual(
      [],
    );
  });

  it('checks adaptive branches against keys converted later, including shifted combo outputs', () => {
    const source: Layout = {
      ...withMacro([after(':')]),
      combos: [{ keys: ['R0', 'LHI'], binding: { kind: 'kp', keycode: 'SEMI' } }],
    };
    const { at } = copy(source, ['base'], { ...draft, hostLocale: 'abnt2' });
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*adaptive branch 1.*:.*SEMI/),
    );
  });

  it('lists the new match in Fold mode when the destination compares keycodes in both modes', () => {
    const source: Layout = { ...withMacro([kp('a'), after('A')]), hostLocale: 'symbols' };
    expect(runMacro(source)).toBe('ay');
    expect(runMacro(source, true)).toBe('ax');
    const { layout, at } = copy(source, ['base'], { ...draft, hostLocale: 'us' });
    expect(beforeAndAfterSave(layout)).toEqual(['ay', 'ay']);
    expect(beforeAndAfterSave(layout, true)).toEqual(['ay', 'ay']);
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*adaptive branch 1.*A.*“a”.*Fold/),
    );
  });

  it('flags new literal matches for accented letters and a sentence space', () => {
    const source = withMacro([kp('é'), after('É')]);
    expect(runMacro(source)).toBe('éx');
    const literal = copy(source, ['base']);
    expect(beforeAndAfterSave(literal.layout)).toEqual(['éy', 'éy']);
    expect(literal.at.imported?.losses).toContainEqual(expect.stringMatching(/É.*é.*case/));

    const spaces: Layout = {
      ...withMacro([{ kind: 'sentence_space' }, after('SPACE')]),
      hostLocale: 'symbols',
    };
    expect(runMacro(spaces)).toBe(' x');
    const coded = copy(spaces, ['base'], { ...draft, hostLocale: 'us' });
    expect(beforeAndAfterSave(coded.layout)).toEqual([' y', ' y']);
    expect(coded.at.imported?.losses).toContainEqual(
      expect.stringMatching(/SPACE.*sentence space/),
    );
  });

  it.each([
    ['SQT', false, '1é', '1á'],
    ['SQT', true, '1ë', '1ä'],
    ['N6', true, '1ê', '1â'],
  ] as const)(
    'reports the previous press exposed by dead key %s with shift %s',
    (code, shift, before, expected) => {
      const source: Layout = {
        ...withMacro([
          numberKey,
          ...(shift ? [{ kind: 'sk' as const, mod: 'LSHIFT' as const }] : []),
          { kind: 'kp', keycode: code, symbol: '' },
          {
            kind: 'adaptive',
            default: kp('e'),
            triggers: [{ afterAny: ['N1'], binding: kp('a') }],
          },
        ]),
        hostLocale: 'us-intl',
      };
      expect(runMacro(source)).toBe(before);
      const result = copy(source, ['base'], { ...draft, hostLocale: 'us' });
      expect(beforeAndAfterSave(result.layout)).toEqual([expected, expected]);
      expect(result.at.imported?.losses).toContainEqual(
        expect.stringMatching(new RegExp(`Numbers L0.*adaptive branch 1.*N1.*${code}.*previous`)),
      );
      if (shift) expect(result.at.imported?.losses?.join(' ')).toMatch(/shift/i);
    },
  );

  it('warns about a dead key in a later combo but keeps compatible cross-host imports clean', () => {
    const source: Layout = {
      ...withMacro([after('N1')]),
      hostLocale: 'us-intl',
      combos: [{ keys: ['L0', 'R0'], binding: { kind: 'kp', keycode: 'SQT' } }],
    };
    const { at } = copy(source, ['base'], { ...draft, hostLocale: 'us' });
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*adaptive branch 1.*N1.*Combo L0\+R0.*SQT.*previous/),
    );
    const same = copy(source, ['base'], { ...draft, hostLocale: 'us-intl' });
    expect(same.at.imported?.losses).toEqual([]);
  });

  it('keeps Caps Word where the host supports the keycode and previews the literal difference', () => {
    const source = withMacro([{ kind: 'caps_word' }, numberKey]);
    expect(runMacro(source)).toBe('!');
    const sameKey = copy(source, ['base'], { ...draft, hostLocale: 'abnt2' });
    expect(beforeAndAfterSave(sameKey.layout)).toEqual(['!', '!']);
    expect(sameKey.at.imported?.losses).toEqual([]);
    const literal = copy(source, ['base']);
    expect(beforeAndAfterSave(literal.layout)).toEqual(['1', '1']);
    expect(literal.at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*N1.*Caps Word.*!.*1/),
    );
  });

  it('previews Caps Word differences when AltGr turns a letter into punctuation', () => {
    const source: Layout = {
      ...withMacro([
        { kind: 'caps_word' },
        { kind: 'sk', mod: 'RALT' },
        { kind: 'kp', keycode: 'Q' },
      ]),
      hostLocale: 'abnt2',
    };
    expect(runMacro(source)).toBe('?');
    const literal = copy(source, ['base']);
    expect(beforeAndAfterSave(literal.layout)).toEqual(['/', '/']);
    expect(literal.at.imported?.losses).toContainEqual(
      expect.stringMatching(/Numbers L0.*Q.*Caps Word.*AltGr.*\?.*\//),
    );
  });

  it('keeps tags and case-insensitive triggers when moving from symbols to keycodes', () => {
    const source: Layout = {
      ...withMacro([
        { kind: 'kp', symbol: 'A', tag: 'letter' },
        {
          kind: 'adaptive',
          default: kp('x'),
          triggers: [{ afterAny: ['a'], afterTags: ['letter'], binding: kp('y') }],
        },
      ]),
      hostLocale: 'symbols',
    };
    expect(runMacro(source)).toBe('Ay');
    const { layout } = copy(source, ['base'], { ...draft, hostLocale: 'us' });
    expect(beforeAndAfterSave(layout)).toEqual(['Ay', 'Ay']);
  });

  it('shows the plain and shifted outputs of missing keys, defaults and combos from the editor', () => {
    const wide: Layout = {
      ...draft,
      hostLocale: 'us',
      geometry: { preset: '3x6+3' },
      layers: [
        {
          id: 'num',
          name: 'Numbers',
          bindings: {
            '*': numberKey,
            LTO: { kind: 'macro', steps: [numberKey] },
          },
        },
      ],
      combos: [{ keys: ['LTO', 'RTO'], binding: numberKey }],
    };
    const losses = copy(wide, ['num']).at.imported?.losses;
    expect(losses).toHaveLength(7);
    for (const warning of losses ?? []) expect(warning).toMatch(/types 1, ! with shift.*missing/);
  });

  it('preserves plain and shifted host keycodes on nested keys, defaults and combos after saving', () => {
    const one: Binding = { kind: 'kp', keycode: 'N1', tag: 'num' };
    const source: Layout = {
      ...draft,
      hostLocale: 'us',
      layers: [
        {
          id: 'base',
          bindings: {
            '*': one,
            R0: { kind: 'hold_tap', tap: one, hold: { kind: 'mod', mod: 'LCTRL' } },
            LHI: { kind: 'mod', mod: 'LSHIFT' },
          },
        },
      ],
      combos: [{ keys: ['L0', 'R0'], binding: one }],
    };
    const { layout, at } = copy(source, ['base']);
    expect(layout.hostLocale).toBeUndefined();
    expect(at.imported?.losses).toEqual([]);
    const saved = safeParseLayout(toCanonicalJson(layout));
    if (!saved.ok) throw Error(saved.error);
    for (const result of [layout, saved.layout]) {
      const compiled = compileLayout(result);
      const machine = new Machine(compiled);
      machine.state.persistentMask |= 1 << 2;
      machine.recomputeMask();
      const tap = (id: string) =>
        machine.perform({ type: 'tap', pos: compiled.keyIndex.get(id)! })[0].symbols;
      const chord = () => machine.perform({ type: 'chord', combo: 0 })[0].symbols;
      expect([tap('R0'), tap('L0'), chord()]).toEqual(['1', '1', '1']);
      machine.perform({ type: 'hold_press', pos: compiled.keyIndex.get('LHI')! });
      expect([tap('R0'), tap('L0'), chord()]).toEqual(['!', '!', '!']);
      expect(result.layers[2].bindings['*']).toMatchObject({ tag: 'num' });
    }
  });

  it('keeps AltGr outputs and ignores inactive keycodes on a symbols host', () => {
    const source: Layout = {
      ...draft,
      hostLocale: 'abnt2',
      layers: [{ id: 'base', bindings: { L0: { kind: 'kp', keycode: 'Q' } } }],
    };
    const { layout } = copy(source, ['base']);
    expect(layout.layers[2].bindings.L0).toMatchObject({
      kind: 'mod_morph',
      mods: ['RALT'],
      default: { ...kp('q'), shifted: 'Q' },
      morphed: { ...kp('/'), shifted: '?' },
    });
    const direct: Layout = {
      ...draft,
      layers: [
        { id: 'base', bindings: { L0: { kind: 'kp', keycode: 'N1', symbol: 'z', shifted: 'Z' } } },
      ],
    };
    expect(copy(direct, ['base'], source).layout.layers[1].bindings.L0).toEqual({
      ...kp('z'),
      shifted: 'Z',
    });
  });

  it('copies dead keys and reports untranslatable keycodes when the host changes', () => {
    const source: Layout = {
      ...draft,
      hostLocale: 'us-intl',
      layers: [
        {
          id: 'alpha',
          name: 'Letters',
          bindings: {
            R0: { kind: 'kp', keycode: 'SQT' },
            L0: { kind: 'kp', keycode: 'N6' },
            LHI: { kind: 'kp', keycode: 'UNSUPPORTED' },
          },
        },
      ],
    };
    const { layout, at } = copy(source, ['alpha'], { ...draft, hostLocale: 'abnt2' });
    const keys = layout.layers[2].bindings;
    expect(keys.R0).toMatchObject({ kind: 'dead_key', diacritic: '´', shifted: '¨' });
    expect(keys.L0).toMatchObject({
      kind: 'mod_morph',
      default: kp('6'),
      morphed: { kind: 'dead_key', diacritic: '^' },
    });
    expect(at.imported?.losses).toEqual([
      expect.stringMatching(/Letters LHI.*UNSUPPORTED.*us-intl.*abnt2/),
    ]);
    expect(copy(source, ['alpha'], source).layout.layers[1].bindings).toMatchObject(
      source.layers[0].bindings,
    );
  });

  it('keeps an existing empty layer readable when the draft is saved', () => {
    const before = { ...draft, layers: [...draft.layers, { id: 'empty', bindings: {} }] };
    const saved = safeParseLayout(toCanonicalJson(copy(draft, ['sym'], before).layout));
    expect(saved.ok && saved.layout.layers[2].bindings).toEqual({});
  });

  it('preserves inherited one-shot settings inside keys, defaults and combos after reopening', () => {
    const sticky: Binding = { kind: 'sk', mod: 'LSHIFT' };
    const once: Binding = { kind: 'sl', layer: 'sym', releaseAfterMs: 800 };
    const source: Layout = {
      ...draft,
      behaviorDefaults: {
        sk: { quickRelease: true, releaseAfterMs: 1500 },
        sl: { ignoreModifiers: true },
      },
      layers: [
        draft.layers[0],
        {
          id: 'sym',
          bindings: {
            '*': sticky,
            L0: { kind: 'hold_tap', tap: once, hold: sticky },
          },
        },
      ],
      combos: [{ keys: ['L0', 'R0'], binding: { kind: 'macro', steps: [sticky], then: [once] } }],
    };
    const before = {
      ...draft,
      behaviorDefaults: { sl: { quickRelease: false }, sk: { ignoreModifiers: false } },
    };
    const { layout, at } = copy(source, ['sym'], before);
    expect(at.imported?.losses).toEqual([]);
    expect(layout.behaviorDefaults).toEqual(before.behaviorDefaults);
    const saved = safeParseLayout(toCanonicalJson(layout));
    if (!saved.ok) throw Error(saved.error);
    const layer = saved.layout.layers[2];
    const shift = { ...sticky, quickRelease: true, releaseAfterMs: 1500, ignoreModifiers: true };
    const target = { ...once, layer: layer.id, quickRelease: true, ignoreModifiers: true };
    expect(layer.bindings['*']).toEqual(shift);
    expect(layer.bindings.L0).toMatchObject({ tap: target, hold: shift });
    expect(saved.layout.combos?.[0].binding).toMatchObject({ steps: [shift], then: [target] });
    expect(sticky).toEqual({ kind: 'sk', mod: 'LSHIFT' });
  });

  it('shows the entire macro tail in the loss preview', () => {
    const binding: Binding = {
      kind: 'macro',
      symbols: 'x',
      then: [kp('y'), { kind: 'tog', layer: 'sym' }],
    };
    const source = {
      ...draft,
      layers: [{ id: 'base', bindings: { L0: binding } }, draft.layers[1]],
    };
    expect(copy(source, ['base']).at.imported?.losses).toEqual([
      expect.stringMatching(/L0.*types x.*y.*toggles Symbols.*now.*types x.*y/),
    ]);
  });

  it('never revives shadowed text when the last explicit macro step is removed', () => {
    const binding: Binding = {
      kind: 'macro',
      tag: 'keep',
      symbols: 'x',
      steps: [{ kind: 'tog', layer: 'sym' }],
      then: [kp('y')],
    };
    const source = {
      ...draft,
      layers: [{ id: 'base', bindings: { L0: binding } }, draft.layers[1]],
    };
    const { layout, at } = copy(source, ['base']);
    const saved = safeParseLayout(toCanonicalJson(layout));
    if (!saved.ok) throw Error(saved.error);
    for (const result of [layout, saved.layout]) {
      const macro = result.layers[2].bindings.L0;
      expect(macro).toMatchObject({ kind: 'macro', tag: 'keep', then: [kp('y')] });
      expect(macro.kind === 'macro' && macroSteps(macro)).toEqual([kp('y')]);
    }
    expect(at.imported?.losses).toEqual([expect.stringMatching(/toggles Symbols.*now.*types y/)]);
  });

  it('keeps Magic Romak’s cycle between the copies and the euro chord on Symbols 2', () => {
    const { layout, at } = copy(magic, ['sym', 'num']);
    const [, , num, sym] = layout.layers;
    expect(layout.layers.map((l) => l.name)).toEqual(['Base', 'Symbols', 'Numbers', 'Symbols 2']);
    expect(at.layer).toBe(num.id);
    expect(layout.layers[0].bindings.R0).toEqual({ kind: 'mo', layer: 'sym' });
    expect(num.bindings.R0).toMatchObject({ kind: 'lt', layer: sym.id });
    expect(sym.bindings.L0).toMatchObject({ kind: 'lt', layer: num.id });
    expect(
      layout.combos?.find((c) => c.binding.kind === 'kp' && c.binding.symbol === '€'),
    ).toMatchObject({ layers: [sym.id], timeoutMs: 30 });
    expect(at.imported).toEqual({ losses: [], unreachable: ['Numbers', 'Symbols 2'] });
  });

  it('drops only the missing hold or macro step, even when a matching id already exists', () => {
    const numbers = copy(magic, ['num']);
    expect(numbers.layout.layers[2].bindings.R0).toEqual(kp(' '));
    expect(numbers.at.imported?.losses).toEqual([
      expect.stringMatching(/Numbers.*R0.*hold.*Symbols.*not selected/i),
    ]);
    const alpha = copy(magic, ['alpha2']);
    expect(alpha.layout.layers[2].bindings.LBM).toEqual({ kind: 'macro', symbols: 'ç' });
    expect(alpha.at.imported?.losses).toContainEqual(
      expect.stringMatching(/Alpha 2.*LBM.*Ç extension.*not selected/i),
    );
  });

  it('names the new target when a macro loses only one step', () => {
    const binding: Binding = {
      kind: 'macro',
      steps: [
        { kind: 'tog', layer: 'sym' },
        { kind: 'tog', layer: 'out' },
      ],
    };
    const source: Layout = {
      ...draft,
      layers: [
        { id: 'base', bindings: { L0: binding } },
        draft.layers[1],
        { id: 'out', name: 'Third', bindings: {} },
      ],
    };
    const { at } = copy(source, ['base', 'sym']);
    expect(at.imported?.losses).toEqual([
      expect.stringMatching(/toggles Symbols, then toggles Third.*now “toggles Symbols 2”/),
    ]);
  });

  it('shows what remains of nested bindings even when a new id matches another old id', () => {
    const macro: Binding = {
      kind: 'macro',
      steps: [kp('x'), { kind: 'sl', layer: 'out' }],
      then: [{ kind: 'tog', layer: 'two' }],
    };
    const source: Layout = {
      ...draft,
      layers: [
        {
          id: 'one',
          name: 'Two',
          bindings: {
            L0: { kind: 'layer_morph', layers: ['two', 'out'], active: macro, inactive: kp('y') },
          },
        },
        { id: 'two', name: 'One', bindings: {} },
        { id: 'out', name: 'Third', bindings: {} },
      ],
      combos: [
        {
          keys: ['L0', 'R0'],
          binding: { kind: 'hold_tap', tap: kp('m'), hold: { kind: 'mo', layer: 'one' } },
        },
        { keys: ['LHI', 'LHM'], binding: { kind: 'mo', layer: 'out' } },
      ],
    };
    const { layout, at } = copy(source, ['one', 'two']);
    expect(layout.layers[2].bindings.L0).toEqual({
      kind: 'layer_morph',
      layers: ['one'],
      active: { kind: 'macro', steps: [kp('x')], then: [{ kind: 'tog', layer: 'one' }] },
      inactive: kp('y'),
    });
    expect(layout.combos).toHaveLength(1);
    expect(layout.combos?.[0].binding).toMatchObject({ hold: { layer: 'two' } });
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Two L0.*Third.*now.*types x/i),
    );
    expect(at.imported?.losses).toContainEqual(
      expect.stringMatching(/Combo LHI\+LHM.*Two, One.*dropped.*Third/),
    );
  });

  it('matches keys by id, reports outer outputs including defaults, and drops an incomplete chord', () => {
    const wide: Layout = {
      ...draft,
      geometry: { preset: '3x6+3' },
      layers: [
        draft.layers[0],
        {
          id: 'sym',
          name: 'Symbols',
          bindings: { '*': kp('@'), LTO: kp('!'), RHO: { kind: 'trans' }, RHM: kp('7') },
        },
      ],
      combos: [{ keys: ['LTO', 'RHM'], binding: kp('~') }],
    };
    const { layout, at } = copy(wide, ['sym']);
    expect(layout.layers[2].bindings).toEqual({ '*': kp('@'), RHM: kp('7') });
    expect(layout.combos ?? []).toHaveLength(0);
    const losses = at.imported?.losses;
    expect(losses).toHaveLength(6);
    expect(losses).toContainEqual(expect.stringMatching(/Symbols 2.*LTO.*!.*missing/i));
    expect(losses).toContainEqual(expect.stringMatching(/Symbols 2.*LHO.*@.*missing/i));
    expect(losses).toContainEqual(expect.stringMatching(/LTO\+RHM.*Symbols 2.*~.*missing.*LTO/i));
    const back = copy(layout, [layout.layers[2].id], wide);
    expect(back.layout.layers[2].bindings.LTO).toEqual({ kind: 'trans' });
    expect(back.layout.layers[2].bindings.RHM).toEqual(kp('7'));
    expect(back.at.imported?.losses).toEqual([]);
  });

  it('restricts shared and global combos once, retaining incumbent chords where they conflict', () => {
    const conflict = { keys: ['LHI', 'LHM'], binding: kp('!') };
    const shared = {
      keys: ['RHI', 'RHM'],
      binding: kp('€'),
      role: 'command' as const,
      slowRelease: true,
      timeoutMs: 48,
    };
    const source = {
      ...draft,
      combos: [
        { ...conflict, keys: ['LHM', 'LHI'], binding: kp('1') },
        shared,
        { ...shared, binding: kp('2'), layers: ['sym'] },
        { ...conflict, keys: ['L0', 'R0'], layers: ['base', 'sym'] },
      ],
    };
    const before = { ...draft, combos: [conflict, { ...shared, id: 'rhi-rhm', layers: ['sym'] }] };
    const { layout, at } = copy(source, ['sym', 'base'], before);
    const scope = layout.layers.slice(2).map((l) => l.id);
    expect(layout.combos).toEqual([
      ...before.combos,
      expect.objectContaining({ ...shared, id: 'rhi-rhm-2', layers: scope }),
      expect.objectContaining({ keys: ['L0', 'R0'], layers: scope }),
    ]);
    expect(at.imported?.losses).toEqual([
      expect.stringMatching(/LHM\+LHI.*Base 2, Symbols 2.*already/),
      expect.stringMatching(/RHI\+RHM.*Symbols 2.*already/),
    ]);
  });

  it('copies a condition only with its target and every prerequisite', () => {
    const source: Layout = {
      ...draft,
      layers: [
        ...draft.layers,
        { id: 'num', name: 'Numbers', bindings: {} },
        { id: 'ext', name: 'Extras', bindings: {} },
      ],
      conditionalLayers: [{ if: ['num', 'sym'], then: 'ext' }],
    };
    const all = copy(source, ['num', 'sym', 'ext']);
    const [, , sym, num, ext] = all.layout.layers;
    expect(all.layout.conditionalLayers).toEqual([{ if: [num.id, sym.id], then: ext.id }]);
    expect(all.at.imported?.unreachable).toEqual(['Symbols 2', 'Numbers', 'Extras']);
    const some = copy(source, ['num', 'ext']);
    expect(some.layout.conditionalLayers).toBeUndefined();
    expect(some.at.imported?.losses).toEqual([
      expect.stringMatching(/Extras.*Numbers.*Symbols.*not selected.*Symbols/),
    ]);
    expect(copy(source, ['num', 'sym']).at.imported?.losses).toEqual([]);
  });

  it('takes a snapshot of source keys and chords', () => {
    const source: Layout = structuredClone({
      ...draft,
      combos: [{ keys: ['L0', 'R0'], binding: kp('x') }],
    });
    const { layout } = copy(source, ['sym']);
    Object.assign(source.layers[1].bindings.LHI, kp('y'));
    source.combos?.[0].keys.pop();
    expect(layout.layers[2].bindings.LHI).toEqual(kp('!'));
    expect(layout.combos?.[0].keys).toEqual(['L0', 'R0']);
  });

  it('can save and reopen a layer when every explicit key is missing on the new board', () => {
    const source: Layout = {
      ...draft,
      geometry: { preset: '3x6+3' },
      layers: [draft.layers[0], { id: 'sym', bindings: { LTO: kp('x') } }],
    };
    expect(safeParseLayout(toCanonicalJson(copy(source, ['sym']).layout)).ok).toBe(true);
  });
});
