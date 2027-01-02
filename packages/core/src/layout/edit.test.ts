import { describe, expect, it } from 'vitest';
import { bundledLayout } from '../layouts/index.js';
import { enumerateProducers } from '../sim/producers.js';
import { compileLayout, referencedLayers } from './compile.js';
import { applyEdit, type Edit, type EditOutcome, freeCondition } from './edit.js';
import { addableKeys, geometryWithKeys, keysInUse } from './geometry-edit.js';
import { changeLayerId, keyBinding, mapLayerTargets } from './ops.js';
import type { Binding, Layout } from './types.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

const layout: Layout = {
  format: 'layerbench/layout@1',
  name: 'Test',
  geometry: { preset: '3x5+2' },
  keys: { space: 'L0' },
  layers: [
    { id: 'base', name: 'Base', bindings: { LHM: kp('a'), LHI: kp('b') } },
    { id: 'upper', name: 'Upper', bindings: { '*': { kind: 'trans' }, LHM: kp('1') } },
  ],
};

/** The outcome of an edit that has to land, so a test reads what it landed on. */
function landed(before: Layout, edit: Edit) {
  const o = applyEdit(before, edit);
  if (o.status !== 'landed') {
    throw new Error(`${edit.kind} was ${o.status}${'message' in o ? `: ${o.message}` : ''}`);
  }
  return o;
}

const ids = (l: Layout) => l.layers.map((x) => x.id);

describe('the binding a key carries as authored', () => {
  it('is its own entry, not the one the layer falls through to', () => {
    expect(keyBinding(layout, 0, 'LHM')).toEqual(kp('a'));
    expect(keyBinding(layout, 1, 'LHI')).toBeUndefined();
    expect(keyBinding(layout, 9, 'LHM')).toBeUndefined();
  });
});

describe('edits to keys', () => {
  it('binds every key listed, and lands on them without disturbing the other layers', () => {
    const o = landed(layout, {
      kind: 'bind',
      layer: 'upper',
      keys: ['LHI', 'LHR'],
      binding: kp('2'),
    });
    expect(o.layout.layers[1].bindings).toMatchObject({ LHI: kp('2'), LHR: kp('2') });
    expect(o.layout.layers[0]).toBe(layout.layers[0]);
    expect(o.at).toEqual({ keys: ['LHI', 'LHR'] });
  });

  it('swaps an explicit key with an implicit one by moving, not duplicating', () => {
    const o = landed(layout, { kind: 'swap', layer: 'upper', from: 'LHM', to: 'LHI' });
    expect(o.layout.layers[1].bindings.LHI).toEqual(kp('1'));
    expect('LHM' in o.layout.layers[1].bindings).toBe(false);
    expect(o.at).toEqual({ keys: ['LHI'] });
  });

  it('copies onto a key, overwriting what was there and leaving the source alone', () => {
    const o = landed(layout, { kind: 'copy', layer: 'base', from: 'LHM', to: 'LHI' });
    expect(o.layout.layers[0].bindings).toMatchObject({ LHM: kp('a'), LHI: kp('a') });
    expect(o.at).toEqual({ keys: ['LHI'] });
  });

  it('copying an implicit key makes the target implicit too', () => {
    const o = landed(layout, { kind: 'copy', layer: 'upper', from: 'LHI', to: 'LHM' });
    expect('LHM' in o.layout.layers[1].bindings).toBe(false);
  });

  it('copies onto a key of another layer, and lands there', () => {
    const o = landed(layout, {
      kind: 'copy',
      layer: 'base',
      from: 'LHM',
      to: 'LHR',
      toLayer: 'upper',
    });
    expect(o.layout.layers[1].bindings.LHR).toEqual(kp('a'));
    expect(o.layout.layers[0]).toBe(layout.layers[0]);
    expect(o.at).toEqual({ layer: 'upper', keys: ['LHR'] });
  });

  it('swaps keys of two layers, the same key too, and lands on the layer of the one tapped', () => {
    const o = landed(layout, {
      kind: 'swap',
      layer: 'base',
      from: 'LHM',
      to: 'LHM',
      toLayer: 'upper',
    });
    expect(o.layout.layers[0].bindings.LHM).toEqual(kp('1'));
    expect(o.layout.layers[1].bindings.LHM).toEqual(kp('a'));
    expect(o.at).toEqual({ layer: 'upper', keys: ['LHM'] });
  });

  it('carries what a key with no binding does on its layer, unless the other gives the same', () => {
    // LHR does nothing on the base: Nothing, written out, since above the base it would be
    // Transparent and show the base through.
    const up = landed(layout, {
      kind: 'copy',
      layer: 'base',
      from: 'LHR',
      to: 'LHM',
      toLayer: 'upper',
    });
    expect(up.layout.layers[1].bindings.LHM).toEqual({ kind: 'none' });
    // Between two layers that are Transparent where nothing is set, it stays unset.
    const three: Layout = {
      ...layout,
      layers: [...layout.layers, { id: 'third', name: 'Third', bindings: { LHI: kp('3') } }],
    };
    const across = landed(three, {
      kind: 'copy',
      layer: 'upper',
      from: 'LHR',
      to: 'LHI',
      toLayer: 'third',
    });
    expect('LHI' in across.layout.layers[2].bindings).toBe(false);
    // A swap carries both ways: the base's empty key goes up as Nothing, and the upper one's
    // Transparent comes down as Nothing too, nothing lying below the base: the base's default, so
    // the key is left unset.
    const swapped = landed(layout, {
      kind: 'swap',
      layer: 'base',
      from: 'LHR',
      to: 'LHI',
      toLayer: 'upper',
    });
    expect(swapped.layout.layers[1].bindings.LHI).toEqual({ kind: 'none' });
    expect('LHR' in swapped.layout.layers[0].bindings).toBe(false);
  });

  it('takes a Transparent key to the base as Nothing, and keeps it Transparent elsewhere', () => {
    const transparent: Layout = {
      ...layout,
      layers: [
        layout.layers[0],
        { ...layout.layers[1], bindings: { ...layout.layers[1].bindings, LHI: { kind: 'trans' } } },
        { id: 'quiet', name: 'Quiet', bindings: { '*': { kind: 'none' } } },
      ],
    };
    const down = landed(transparent, {
      kind: 'copy',
      layer: 'upper',
      from: 'LHI',
      to: 'LHM',
      toLayer: 'base',
    });
    expect(down.layout.layers[0].bindings.LHM).toEqual({ kind: 'none' });
    // A layer whose keys do Nothing where unset: Transparent is written there, and an unset key of
    // its own carried to another such layer, Nothing, stays as the default there.
    const across = landed(transparent, {
      kind: 'copy',
      layer: 'upper',
      from: 'LHI',
      to: 'LHM',
      toLayer: 'quiet',
    });
    expect(across.layout.layers[2].bindings.LHM).toEqual({ kind: 'trans' });
    const unset = landed(transparent, {
      kind: 'copy',
      layer: 'quiet',
      from: 'LHR',
      to: 'LHM',
      toLayer: 'base',
    });
    expect('LHM' in unset.layout.layers[0].bindings).toBe(false);
  });

  it('changes nothing for a layer it cannot find, nor for a key onto itself', () => {
    const missing: Edit = { kind: 'copy', layer: 'base', from: 'LHM', to: 'LHI', toLayer: 'nope' };
    expect(applyEdit(layout, missing).status).toBe('unchanged');
    const itself: Edit = { kind: 'swap', layer: 'base', from: 'LHM', to: 'LHM', toLayer: 'base' };
    expect(applyEdit(layout, itself).status).toBe('unchanged');
  });

  it('sends keys to another layer, clearing them behind only when moving, and lands there', () => {
    const moved = landed(layout, {
      kind: 'send',
      layer: 'base',
      toLayer: 'upper',
      keys: ['LHI'],
      mode: 'move',
    });
    expect(moved.layout.layers[1].bindings.LHI).toEqual(kp('b'));
    expect('LHI' in moved.layout.layers[0].bindings).toBe(false);
    expect(moved.at).toEqual({ layer: 'upper', keys: ['LHI'] });

    const copied = landed(layout, {
      kind: 'send',
      layer: 'base',
      toLayer: 'upper',
      keys: ['LHM', 'LHI'],
      mode: 'copy',
    });
    expect(copied.layout.layers[1].bindings).toMatchObject({ LHM: kp('a'), LHI: kp('b') });
    expect(copied.layout.layers[0].bindings).toMatchObject({ LHM: kp('a'), LHI: kp('b') });
  });
});

describe('adaptive keys move as the bindings they are', () => {
  const adaptiveKey: Binding = {
    kind: 'adaptive',
    default: kp('h'),
    triggers: [{ afterAny: ['a'], binding: kp('v') }],
  };
  const altRepeat: Binding = { kind: 'adaptive', default: { kind: 'key_repeat' }, triggers: [] };
  const withAdaptive: Layout = {
    ...layout,
    layers: [
      { ...layout.layers[0], bindings: { ...layout.layers[0].bindings, LHM: adaptiveKey } },
      { ...layout.layers[1], bindings: { ...layout.layers[1].bindings, LHI: altRepeat } },
    ],
  };

  it('carries an adaptive key along when its key is swapped', () => {
    const o = landed(withAdaptive, { kind: 'swap', layer: 'base', from: 'LHM', to: 'LHI' });
    expect(o.layout.layers[0].bindings.LHI).toBe(adaptiveKey);
    expect(o.layout.layers[0].bindings.LHM).toEqual(kp('b'));
  });

  it('copies an adaptive key onto another key as a copy of its own', () => {
    const o = landed(withAdaptive, { kind: 'copy', layer: 'base', from: 'LHM', to: 'LHI' });
    expect(o.layout.layers[0].bindings.LHI).toEqual(adaptiveKey);
    expect(o.layout.layers[0].bindings.LHM).toBe(adaptiveKey);
  });

  it('sends an alt repeat to another layer, keeping it only when copying', () => {
    const send = (mode: 'move' | 'copy'): Edit => ({
      kind: 'send',
      layer: 'upper',
      toLayer: 'base',
      keys: ['LHI'],
      mode,
    });
    const moved = landed(withAdaptive, send('move'));
    expect(moved.layout.layers[0].bindings.LHI).toBe(altRepeat);
    expect('LHI' in moved.layout.layers[1].bindings).toBe(false);
    expect(landed(withAdaptive, send('copy')).layout.layers[1].bindings.LHI).toBe(altRepeat);
  });
});

describe('layers', () => {
  const three: Layout = {
    ...layout,
    layers: [...layout.layers, { id: 'third', name: 'Third', bindings: {} }],
  };

  it('adds a layer under an unused id, and lands on it with no keys', () => {
    const once = landed(layout, { kind: 'addLayer', name: 'Nav' });
    expect(once.layout.layers[2]).toEqual({
      id: 'nav',
      name: 'Nav',
      bindings: { '*': { kind: 'trans' } },
    });
    expect(once.at).toEqual({ layer: 'nav', keys: [] });
    expect(landed(once.layout, { kind: 'addLayer', name: 'Nav' }).at.layer).toBe('nav-2');
  });

  // Numbered by how many layers there were, this one came out as nav-3 and would not compile.
  it('never numbers a new layer onto an id still in use', () => {
    const gapped: Layout = {
      ...layout,
      layers: [layout.layers[0], { id: 'nav', bindings: {} }, { id: 'nav-3', bindings: {} }],
    };
    expect(landed(gapped, { kind: 'addLayer', name: 'Nav' }).at.layer).toBe('nav-2');
  });

  it('names a layer without a name by its place, and one with nothing to spell as `layer`', () => {
    const unnamed = landed(layout, { kind: 'addLayer', name: '  ' });
    expect(unnamed.layout.layers[2]).toMatchObject({ id: 'layer-3', name: 'Layer 3' });
    expect(landed(layout, { kind: 'addLayer', name: '数字' }).at.layer).toBe('layer');
  });

  it('moves a layer, and keeps the base layer first', () => {
    expect(ids(landed(three, { kind: 'moveLayer', layer: 'third', to: 1 }).layout)).toEqual([
      'base',
      'third',
      'upper',
    ]);
  });

  it('duplicates a layer next to itself under an unused id, and lands on the copy', () => {
    const once = landed(three, { kind: 'duplicateLayer', layer: 'upper' });
    expect(ids(once.layout)).toEqual(['base', 'upper', 'upper-copy', 'third']);
    expect(once.layout.layers[2].name).toBe('Upper copy');
    expect(once.at).toEqual({ layer: 'upper-copy' });
    expect(landed(once.layout, { kind: 'duplicateLayer', layer: 'upper' }).at.layer).toBe(
      'upper-copy-2',
    );
  });

  it('gives a copy of the base layer the base meaning of an unlisted key', () => {
    const copy = landed(three, { kind: 'duplicateLayer', layer: 'base' }).layout.layers[1];
    expect(copy.bindings['*']).toEqual({ kind: 'none' });
    expect(copy.bindings.LHM).toEqual(kp('a'));
  });

  it('renames a layer to the name trimmed, and colours it or gives it back its automatic colour', () => {
    const renamed = landed(layout, { kind: 'renameLayer', layer: 'upper', name: ' Shifted ' });
    expect(renamed.layout.layers[1]).toMatchObject({ id: 'shifted', name: 'Shifted' });
    expect(renamed.at).toEqual({ layer: 'shifted' });
    const red = landed(layout, { kind: 'colorLayer', layer: 'upper', color: 'red' }).layout;
    expect(red.layers[1].color).toBe('red');
    const automatic = landed(red, { kind: 'colorLayer', layer: 'upper', color: undefined });
    expect('color' in automatic.layout.layers[1]).toBe(false);
  });
});

describe("a layer's id", () => {
  const linked: Layout = {
    ...layout,
    layers: [
      {
        id: 'base',
        bindings: {
          LHM: kp('a'),
          L0: { kind: 'hold_tap', tap: kp(' '), hold: { kind: 'mo', layer: 'upper' } },
          R0: { kind: 'macro', symbols: 'ç', then: [{ kind: 'sl', layer: 'upper' }] },
        },
      },
      { id: 'upper', name: 'Upper', bindings: { '*': { kind: 'trans' }, LHM: kp('1') } },
    ],
    combos: [
      {
        id: 'up',
        keys: ['LHM', 'LHI'],
        binding: { kind: 'sl', layer: 'upper' },
        layers: ['upper'],
      },
    ],
    conditionalLayers: [{ if: ['base', 'upper'], then: 'upper' }],
    activators: { upper: [{ from: 'base', via: 'key:base/L0' }] },
    typingPaths: { '1': [{ producer: 'direct:upper/LHM' }] },
  };

  it('changes, and every key, combo, condition, way in and typing path that names it follows', () => {
    const next = landed(linked, { kind: 'renameLayer', layer: 'base', name: 'Alpha1' }).layout;
    expect(next.layers.map((l) => l.id)).toEqual(['alpha1', 'upper']);
    expect(next.conditionalLayers).toEqual([{ if: ['alpha1', 'upper'], then: 'upper' }]);
    expect(next.activators).toEqual({ upper: [{ from: 'alpha1', via: 'key:alpha1/L0' }] });
    const up = landed(next, { kind: 'renameLayer', layer: 'upper', name: 'Alpha2' }).layout;
    expect(up.layers[0].bindings.L0).toEqual({
      kind: 'hold_tap',
      tap: kp(' '),
      hold: { kind: 'mo', layer: 'alpha2' },
    });
    expect(up.layers[0].bindings.R0).toEqual({
      kind: 'macro',
      symbols: 'ç',
      then: [{ kind: 'sl', layer: 'alpha2' }],
    });
    expect(up.combos?.[0]).toMatchObject({
      binding: { kind: 'sl', layer: 'alpha2' },
      layers: ['alpha2'],
    });
    expect(up.typingPaths).toEqual({ '1': [{ producer: 'direct:alpha2/LHM' }] });
    expect(() => compileLayout(up)).not.toThrow();
  });

  it('derives rename and copy IDs from names, avoiding collisions and handling accents', () => {
    const renamed = landed(linked, { kind: 'renameLayer', layer: 'upper', name: ' Bâse ' });
    expect(renamed.layout.layers[1]).toMatchObject({ id: 'base-2', name: 'Bâse' });
    expect(renamed.at.layer).toBe('base-2');
    expect(() => compileLayout(renamed.layout)).not.toThrow();
    const again = landed(renamed.layout, { kind: 'renameLayer', layer: 'base-2', name: 'BASE' });
    expect(again.at.layer).toBe('base-2');
    const copied = landed(linked, { kind: 'duplicateLayer', layer: 'base' });
    expect(copied.layout.layers[1]).toMatchObject({ id: 'base-copy', name: 'base copy' });
    const mismatched = {
      ...linked,
      layers: [{ ...linked.layers[0], name: 'Main Letters' }, linked.layers[1]],
    };
    expect(landed(mismatched, { kind: 'duplicateLayer', layer: 'base' }).at.layer).toBe(
      'main-letters-copy',
    );
    expect(landed(linked, { kind: 'renameLayer', layer: 'upper', name: '数字' }).at.layer).toBe(
      'layer',
    );
  });

  it('refuses an id another layer has, or one no layer could have', () => {
    for (const id of ['upper', 'a b', '']) {
      expect(applyEdit(linked, { kind: 'setLayerId', layer: 'base', id }).status).toBe('refused');
    }
    expect(applyEdit(linked, { kind: 'setLayerId', layer: 'base', id: 'base' }).status).toBe(
      'unchanged',
    );
  });
});

describe('gated layer references', () => {
  it("count a gated hold's prerequisite, keep it when mapping, and follow it through a rename", () => {
    const gated: Binding = { kind: 'mo', layer: 'num', requiresLayer: 'sym' };
    expect(referencedLayers(gated, new Set(), true)).toEqual(new Set(['num', 'sym']));
    expect(referencedLayers(gated, new Set(), false)).toEqual(new Set(['num']));
    // A gated hold whose prerequisite maps to no layer maps to nothing.
    expect(mapLayerTargets(gated, (id) => (id === 'num' ? 'num' : undefined))).toBeNull();
    // Renaming the layer under a nested gated hold renames its prerequisite too.
    const withHold: Layout = {
      format: 'layerbench/layout@1',
      name: 'Gated',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          name: 'Base',
          bindings: {
            L0: {
              kind: 'hold_tap',
              tap: kp(' '),
              hold: { kind: 'mo', layer: 'num', requiresLayer: 'sym' },
            },
          },
        },
        { id: 'num', name: 'Numbers', bindings: {} },
        { id: 'sym', name: 'Symbols', bindings: {} },
      ],
    };
    const renamed = changeLayerId(withHold, 'sym', 'symbols');
    expect(renamed.layers[0].bindings.L0).toEqual({
      kind: 'hold_tap',
      tap: kp(' '),
      hold: { kind: 'mo', layer: 'num', requiresLayer: 'symbols' },
    });
  });
});

describe('the release defaults of one-shot layers and keys', () => {
  it('are set for the whole layout, and taken away when empty', () => {
    const sk = { quickRelease: true, ignoreModifiers: true, releaseAfterMs: 1500 };
    const set = landed(layout, { kind: 'setBehaviorDefaults', defaults: { sk } }).layout;
    expect(set.behaviorDefaults).toEqual({ sk });
    const cleared = landed(set, { kind: 'setBehaviorDefaults', defaults: {} }).layout;
    expect('behaviorDefaults' in cleared).toBe(false);
  });
});

describe('removing a layer', () => {
  const reached: Layout = {
    ...layout,
    layers: [
      {
        id: 'base',
        bindings: {
          LHM: kp('a'),
          L0: { kind: 'mo', layer: 'nav' },
          // An adaptive key whose branch reaches a layer reaches it like any key would.
          LHI: {
            kind: 'adaptive',
            default: kp('h'),
            triggers: [{ afterAny: ['a'], binding: { kind: 'sl', layer: 'sym' } }],
          },
        },
      },
      { id: 'nav', name: 'Nav', bindings: { LHM: kp('←') } },
      { id: 'sym', name: 'Sym', bindings: { LHI: kp('!') } },
    ],
    combos: [
      { id: 'sym-only', keys: ['LHM', 'LHI'], binding: kp('q'), layers: ['sym'] },
      { id: 'both', keys: ['LHR', 'LHI'], binding: kp('z'), layers: ['base', 'sym'] },
    ],
    typingPaths: { '!': [{ producer: 'direct:sym/LHI' }, { producer: 'combo:both' }] },
  };

  it('is refused for the base layer, and for a layer something still reaches, naming what', () => {
    expect(applyEdit(reached, { kind: 'removeLayer', layer: 'base' })).toMatchObject({
      status: 'refused',
      message: 'cannot remove the base layer',
    });
    expect(applyEdit(reached, { kind: 'removeLayer', layer: 'nav' })).toMatchObject({
      status: 'refused',
      message: 'Nav is still reached from base L0. Point those at another layer first.',
    });
    expect(applyEdit(reached, { kind: 'removeLayer', layer: 'sym' })).toMatchObject({
      status: 'refused',
      message: 'Sym is still reached from base LHI. Point those at another layer first.',
    });
  });

  it("is refused in Magic Romak for Numbers, which Alpha 1's thumb reaches", () => {
    const magicRomak = bundledLayout('magic-romak') as Layout;
    const o = applyEdit(magicRomak, { kind: 'removeLayer', layer: 'num' });
    expect(o.status).toBe('refused');
    expect('message' in o && o.message).toMatch(/^Numbers is still reached from Alpha 1 L0\b/);
  });

  it('takes along what only exists on that layer', () => {
    const unreached: Layout = {
      ...reached,
      layers: [{ ...reached.layers[0], bindings: { LHM: kp('a') } }, ...reached.layers.slice(1)],
    };
    const o = landed(unreached, { kind: 'removeLayer', layer: 'sym' });
    expect(ids(o.layout)).toEqual(['base', 'nav']);
    expect(o.layout.combos?.map((c) => [c.id, c.layers])).toEqual([['both', ['base']]]);
    expect(o.layout.typingPaths?.['!']).toEqual([{ producer: 'combo:both' }]);
    // Whoever shows the layout keeps showing what it can: the edit is about no layer of its own.
    expect(o.at).toEqual({});
  });
});

describe('combos', () => {
  const combo = (keys: string[], layer = 'base'): Edit => ({
    kind: 'addCombo',
    layer,
    keys,
    binding: kp('q'),
  });

  it('adds a combo on the layer given, under an unused id, with the defaults ZMK has', () => {
    const once = landed(layout, combo(['LHM', 'LHI']));
    expect(once.layout.combos).toEqual([
      {
        id: 'lhm-lhi',
        keys: ['LHM', 'LHI'],
        binding: kp('q'),
        layers: ['base'],
        timeoutMs: 50,
        slowRelease: false,
      },
    ]);
    // The same keys on another layer are another combo, not the first one again.
    const twice = landed(once.layout, combo(['LHM', 'LHI'], 'upper'));
    expect(twice.layout.combos?.map((c) => c.id)).toEqual(['lhm-lhi', 'lhm-lhi-2']);
  });

  it('is refused with fewer than two keys', () => {
    expect(applyEdit(layout, combo(['LHM']))).toMatchObject({
      status: 'refused',
      message: 'a combo needs at least two keys and an output',
    });
  });

  // A saved layout can hold two combos under one id.
  it('removes the combo at its place, even when another has its id', () => {
    const twins: Layout = {
      ...layout,
      combos: [
        { id: 'twin', keys: ['LHM', 'LHI'], binding: kp('q'), layers: ['base'] },
        { id: 'twin', keys: ['LHM', 'LHI'], binding: kp('z'), layers: ['upper'] },
      ],
    };
    const removed = landed(twins, { kind: 'removeCombo', combo: 1 });
    expect(removed.layout.combos?.map((c) => c.binding)).toEqual([kp('q')]);
  });
});

describe('changing a combo', () => {
  const withCombos: Layout = {
    ...layout,
    combos: [
      { id: 'lhm-lhi', keys: ['LHM', 'LHI'], binding: kp('q'), layers: ['base'] },
      { id: 'lhm-lhr', keys: ['LHM', 'LHR'], binding: kp('z'), layers: ['upper'] },
    ],
    typingPaths: { q: [{ producer: 'combo:lhm-lhi' }] },
  };

  /** Every producer the simulator makes for the layout: the ids a typing path can name. */
  const producerIds = (l: Layout) => [...enumerateProducers(compileLayout(l), 'model').byId.keys()];
  const pathOf = (l: Layout, symbol: string) => l.typingPaths?.[symbol]?.map((e) => e.producer);
  const geoKey = (id: string, x: number) => ({
    id,
    hand: 'L' as const,
    finger: 'LI' as const,
    row: 1 as const,
    col: 4,
    x,
    y: 0,
    w: 1,
    h: 1,
    rotation: 0,
    home: false,
    thumb: false,
    inner: false,
  });
  const update = (change: Omit<Extract<Edit, { kind: 'updateCombo' }>, 'kind' | 'combo'>, at = 0) =>
    applyEdit(withCombos, { kind: 'updateCombo', combo: at, ...change });

  it('changes the output to any binding, keeping the id, the keys and the rest', () => {
    const tapHold: Binding = { kind: 'hold_tap', tap: kp('a'), hold: kp('b') };
    const o = landed(withCombos, { kind: 'updateCombo', combo: 0, binding: tapHold });
    expect(o.layout.combos?.[0]).toEqual({ ...withCombos.combos?.[0], binding: tapHold });
    expect(o.layout.combos?.[1]).toEqual(withCombos.combos?.[1]);
  });

  it('refuses Transparent on a combo added or changed', () => {
    const binding: Binding = { kind: 'trans' };
    const changed = applyEdit(withCombos, { kind: 'updateCombo', combo: 0, binding });
    expect(changed).toMatchObject({ status: 'refused', message: /cannot be Transparent/ });
    const added = applyEdit(withCombos, {
      kind: 'addCombo',
      layer: 'base',
      keys: ['LHP', 'LHR'],
      binding,
    });
    expect(added).toMatchObject({ status: 'refused', message: /cannot be Transparent/ });
  });

  it('sets the timeout', () => {
    const o = landed(withCombos, { kind: 'updateCombo', combo: 1, timeoutMs: 80 });
    expect(o.layout.combos?.[1]).toMatchObject({ timeoutMs: 80, id: 'lhm-lhr' });
  });

  it('changes the layers to those chosen, more than one', () => {
    const o = landed(withCombos, {
      kind: 'updateCombo',
      combo: 0,
      layers: ['base', 'upper', 'base'],
    });
    expect(o.layout.combos?.[0].layers).toEqual(['base', 'upper']);
  });

  it('gives a combo on other keys the id of those keys, kept free, and its typing path follows', () => {
    expect(producerIds(withCombos)).toContain('combo:lhm-lhi');
    const o = landed(withCombos, { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHI'] });
    expect(o.layout.combos?.[0]).toMatchObject({ id: 'lhr-lhi', keys: ['LHR', 'LHI'] });
    expect(pathOf(o.layout, 'q')).toEqual(['combo:lhr-lhi']);
    expect(producerIds(o.layout)).toContain('combo:lhr-lhi');
    // Another combo already has the id of the keys, though not their layer: the id is numbered.
    const numbered = landed(withCombos, { kind: 'updateCombo', combo: 0, keys: ['LHM', 'LHR'] });
    expect(numbered.layout.combos?.[0].id).toBe('lhm-lhr-2');
  });

  it('follows a twin under one id by the symbol a path is for, and leaves one both make', () => {
    const twins: Layout = {
      ...withCombos,
      combos: [
        { id: 'twin', keys: ['LHM', 'LHI'], binding: kp('q'), layers: ['base'] },
        { id: 'twin', keys: ['LHM', 'LHR'], binding: kp('z'), layers: ['base'] },
      ],
      typingPaths: { q: [{ producer: 'combo:twin' }], z: [{ producer: 'combo:twin' }] },
    };
    const o = landed(twins, { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHI'] });
    expect(o.layout.combos?.[0].id).toBe('lhr-lhi');
    expect(o.layout.typingPaths).toEqual({
      q: [{ producer: 'combo:lhr-lhi' }],
      z: [{ producer: 'combo:twin' }],
    });
    // Both make q: which one a path means cannot be told, so it stays as it was.
    const alike: Layout = {
      ...twins,
      combos: twins.combos?.map((c) => ({ ...c, binding: kp('q') })),
      typingPaths: { q: [{ producer: 'combo:twin' }] },
    };
    const same = landed(alike, { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHI'] });
    expect(same.layout.typingPaths).toBe(alike.typingPaths);
  });

  it('follows a combo that is the dead key into the paths of the letters it accents', () => {
    const dead: Layout = {
      ...layout,
      combos: [
        {
          id: 'dk',
          keys: ['LHR', 'LHI'],
          binding: { kind: 'dead_key', diacritic: '^' },
          layers: ['base'],
        },
      ],
    };
    const made = producerIds(dead).filter((id) => id.startsWith('deadkey:combo:dk'));
    expect(made).toContain('deadkey:combo:dk+direct:base/LHM');
    const o = landed(
      { ...dead, typingPaths: { â: made.map((producer) => ({ producer })) } },
      { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHP'] },
    );
    const now = pathOf(o.layout, 'â') ?? [];
    expect(now).toContain('deadkey:combo:lhr-lhp+direct:base/LHM');
    expect(now.every((id) => producerIds(o.layout).includes(id))).toBe(true);
  });

  it('follows a combo that is the letter after a dead key on a key', () => {
    const dead: Layout = {
      ...layout,
      layers: [
        { id: 'base', name: 'Base', bindings: { LTR: { kind: 'dead_key', diacritic: '^' } } },
        layout.layers[1],
      ],
      combos: [{ id: 'ltr', keys: ['LHM', 'LHI'], binding: kp('a'), layers: ['base'] }],
    };
    const made = producerIds(dead).filter((id) => id.includes('+combo:ltr'));
    expect(made).toContain('deadkey:base/LTR+combo:ltr');
    const o = landed(
      { ...dead, typingPaths: { â: made.map((producer) => ({ producer })) } },
      { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHI'] },
    );
    expect(pathOf(o.layout, 'â')).toContain('deadkey:base/LTR+combo:lhr-lhi');
    expect(pathOf(o.layout, 'â')?.every((id) => producerIds(o.layout).includes(id))).toBe(true);
  });

  it('names a combo by its whole id before reading a # in it as a suffix', () => {
    const hashed: Layout = {
      ...layout,
      combos: [
        { id: 'old', keys: ['LHM', 'LHI'], binding: kp('a'), layers: ['base'] },
        {
          id: 'old#custom',
          keys: ['LHM', 'LHR'],
          binding: kp('b'),
          layers: ['base'],
        },
      ],
      typingPaths: { a: [{ producer: 'combo:old' }], b: [{ producer: 'combo:old#custom' }] },
    };
    expect(producerIds(hashed)).toEqual(expect.arrayContaining(['combo:old', 'combo:old#custom']));
    const o = landed(hashed, { kind: 'updateCombo', combo: 0, keys: ['LHP', 'LHI'] });
    expect(pathOf(o.layout, 'a')).toEqual(['combo:lhp-lhi']);
    expect(pathOf(o.layout, 'b')).toEqual(['combo:old#custom']);
  });

  it('tells which part of a path is the combo even when the ids hold what joins them', () => {
    const custom: Layout = {
      ...layout,
      keys: { space: 'C' },
      geometry: {
        custom: [geoKey('A', 0), geoKey('A+combo:x', 1), geoKey('C', 2), geoKey('D', 3)],
      },
      layers: [
        {
          id: 'base',
          name: 'Base',
          bindings: { '*': { kind: 'trans' }, 'A+combo:x': { kind: 'dead_key', diacritic: '^' } },
        },
      ],
      combos: [
        { id: 'old', keys: ['A', 'C'], binding: kp('a'), layers: ['base'] },
        { id: 'x+combo:old', keys: ['C', 'D'], binding: kp('b'), layers: ['base'] },
      ],
    };
    const real = 'deadkey:base/A+combo:x+combo:old';
    expect(producerIds(custom)).toContain(real);
    const o = landed(
      { ...custom, typingPaths: { â: [{ producer: real }] } },
      { kind: 'updateCombo', combo: 0, keys: ['A', 'D'] },
    );
    expect(pathOf(o.layout, 'â')).toEqual(['deadkey:base/A+combo:x+combo:a-d']);
    expect(producerIds(o.layout)).toContain('deadkey:base/A+combo:x+combo:a-d');
  });

  it('drops a typing path the combo no longer makes, and keeps the ones it still does', () => {
    const paths: Layout = {
      ...withCombos,
      typingPaths: {
        q: [{ producer: 'combo:lhm-lhi' }, { producer: 'direct:base/LHM' }],
        z: [{ producer: 'combo:lhm-lhi' }],
        // Not about the combo: left alone, even though nothing makes it.
        w: [{ producer: 'combo:gone' }],
      },
    };
    // Another symbol: the entry under q goes, and z, which is now what it makes, stays out of
    // q's list but is not given an entry it never had.
    const other = landed(paths, { kind: 'updateCombo', combo: 0, binding: kp('z') });
    expect(pathOf(other.layout, 'q')).toEqual(['direct:base/LHM']);
    expect(pathOf(other.layout, 'z')).toEqual(['combo:lhm-lhi']);
    expect(pathOf(other.layout, 'w')).toEqual(['combo:gone']);
    // A list that only named the combo goes with it.
    const gone = landed(
      { ...paths, typingPaths: { q: [{ producer: 'combo:lhm-lhi' }] } },
      { kind: 'updateCombo', combo: 0, binding: kp('x') },
    );
    expect(gone.layout.typingPaths).toEqual({});
    // The same symbol another way: the path stays.
    const same = landed(paths, {
      kind: 'updateCombo',
      combo: 0,
      binding: { kind: 'kp', symbol: 'q', tag: 'x' },
    });
    expect(pathOf(same.layout, 'q')).toEqual(['combo:lhm-lhi', 'direct:base/LHM']);
    // Another case is another symbol: a path for q is not one for Q.
    const upper = landed(paths, { kind: 'updateCombo', combo: 0, binding: kp('Q') });
    expect(pathOf(upper.layout, 'q')).toEqual(['direct:base/LHM']);
  });

  it("sets a combo's role: a command gets one, a typing combo none, and its typing paths go with it", () => {
    const paths: Layout = {
      ...withCombos,
      typingPaths: { q: [{ producer: 'combo:lhm-lhi' }, { producer: 'direct:base/LHM' }] },
    };
    const command = landed(paths, { kind: 'updateCombo', combo: 0, role: 'command' });
    expect(command.layout.combos?.[0].role).toBe('command');
    // Nothing presses it now, so the order that named it keeps only the key.
    expect(pathOf(command.layout, 'q')).toEqual(['direct:base/LHM']);
    // Typing again is the plain case: no role written.
    const back = landed(command.layout, { kind: 'updateCombo', combo: 0, role: 'typing' });
    expect('role' in (back.layout.combos?.[0] ?? {})).toBe(false);
    // Typing already: nothing changes.
    expect(applyEdit(paths, { kind: 'updateCombo', combo: 0, role: 'typing' }).status).toBe(
      'unchanged',
    );
  });

  it("reads a path among its symbol's producers when one combo's id is another's id and a suffix", () => {
    const clash: Layout = {
      ...layout,
      combos: [
        {
          id: 'old',
          keys: ['LHM', 'LHI'],
          binding: { kind: 'hold_tap', tap: kp('q'), hold: kp('z') },
          layers: ['base'],
        },
        {
          id: 'old#hold',
          keys: ['LHM', 'LHR'],
          binding: kp('b'),
          layers: ['base'],
        },
      ],
      typingPaths: { z: [{ producer: 'combo:old#hold' }], b: [{ producer: 'combo:old#hold' }] },
    };
    expect(producerIds(clash)).toContain('combo:old#hold');
    const o = landed(clash, { kind: 'updateCombo', combo: 0, keys: ['LHP', 'LHI'] });
    // z is what the first combo makes with a hold; b is the other's, and stays as it is.
    expect(pathOf(o.layout, 'z')).toEqual(['combo:lhp-lhi#hold']);
    expect(pathOf(o.layout, 'b')).toEqual(['combo:old#hold']);
  });

  it("never takes an id whose producers would share an id with another combo's", () => {
    const clash: Layout = {
      ...layout,
      combos: [
        {
          id: 'old',
          keys: ['LHM', 'LHI'],
          binding: { kind: 'hold_tap', tap: kp('q'), hold: kp('z') },
          layers: ['base'],
        },
        {
          id: 'lhp-lhi#hold',
          keys: ['LHM', 'LHR'],
          binding: kp('b'),
          layers: ['base'],
        },
      ],
      typingPaths: { z: [{ producer: 'combo:old#hold' }] },
    };
    const o = landed(clash, { kind: 'updateCombo', combo: 0, keys: ['LHP', 'LHI'] });
    expect(o.layout.combos?.[0].id).toBe('lhp-lhi-2');
    expect(pathOf(o.layout, 'z')).toEqual(['combo:lhp-lhi-2#hold']);
    // Adding one on those keys keeps clear of it the same way.
    const added = landed(clash, {
      kind: 'addCombo',
      layer: 'upper',
      keys: ['LHP', 'LHI'],
      binding: kp('x'),
    });
    expect(added.layout.combos?.[2].id).toBe('lhp-lhi-2');
  });

  it("refuses an output that would give it a producer another combo's id already names", () => {
    const written: Layout = {
      ...layout,
      combos: [
        { id: 'old', keys: ['LHM', 'LHI'], binding: kp('a'), layers: ['base'] },
        {
          id: 'old#hold',
          keys: ['LHM', 'LHR'],
          binding: kp('b'),
          layers: ['base'],
        },
      ],
    };
    const tapHold: Binding = { kind: 'hold_tap', tap: kp('q'), hold: kp('z') };
    expect(applyEdit(written, { kind: 'updateCombo', combo: 0, binding: tapHold })).toMatchObject({
      status: 'refused',
      message: expect.stringMatching(/^combo:old#hold would name an output of another combo too/),
    });
    // A clash the layout already had is not this edit's to refuse.
    const already: Layout = {
      ...written,
      combos: [{ ...written.combos![0], binding: tapHold }, written.combos![1]],
    };
    expect(applyEdit(already, { kind: 'updateCombo', combo: 0, timeoutMs: 80 }).status).toBe(
      'landed',
    );
  });

  it('refuses an output that would make two dead-key producers share an id', () => {
    const dead: Binding = { kind: 'dead_key', diacritic: '´' };
    const combo = (id: string, keys: string[], binding: Binding) => ({
      id,
      keys,
      binding,
      layers: ['base'],
    });
    const written: Layout = {
      ...layout,
      combos: [
        combo('a', ['LHM', 'LHI'], kp('x')),
        combo('b+combo:c', ['LHM', 'LHR'], kp('e')),
        combo('a+combo:b', ['LHR', 'LHI'], dead),
        combo('c', ['LHP', 'LHI'], kp('e')),
      ],
    };
    // As the accent before `b+combo:c`, `a` would make the id `a+combo:b` makes before `c`.
    expect(applyEdit(written, { kind: 'updateCombo', combo: 0, binding: dead })).toMatchObject({
      status: 'refused',
      message: expect.stringMatching(/^deadkey:combo:a\+combo:b\+combo:c would name/),
    });
  });

  it('follows an unnamed combo by the id the compiler gives it', () => {
    const unnamed: Layout = {
      ...withCombos,
      combos: [
        { keys: ['LHM', 'LHI'], binding: kp('q'), layers: ['base'] },
        { keys: ['LHM', 'LHR'], binding: kp('z'), layers: ['upper'] },
      ],
      typingPaths: { q: [{ producer: 'combo:combo0' }], z: [{ producer: 'combo:combo1' }] },
    };
    const o = landed(unnamed, { kind: 'updateCombo', combo: 0, keys: ['LHR', 'LHI'] });
    expect(o.layout.combos?.[0].id).toBe('lhr-lhi');
    expect(o.layout.typingPaths).toEqual({
      q: [{ producer: 'combo:lhr-lhi' }],
      z: [{ producer: 'combo:combo1' }],
    });
  });

  it('tells key sets apart by their keys, whatever characters the ids hold', () => {
    const custom: Layout = {
      ...layout,
      keys: { space: 'C' },
      geometry: { custom: [geoKey('A+B', 0), geoKey('A', 1), geoKey('B+C', 2), geoKey('C', 3)] },
      layers: [{ id: 'base', name: 'Base', bindings: { '*': { kind: 'trans' } } }],
      combos: [
        { id: 'one', keys: ['A+B', 'C'], binding: kp('q'), layers: ['base'] },
        { id: 'two', keys: ['A', 'B+C'], binding: kp('z'), layers: ['base'] },
      ],
    };
    // 'A+B','C' and 'A','B+C' both read A+B+C when joined, but they are not the same keys.
    landed(custom, { kind: 'updateCombo', combo: 1, timeoutMs: 80 });
    expect(applyEdit(custom, { kind: 'updateCombo', combo: 1, keys: ['C', 'A+B'] })).toMatchObject({
      status: 'refused',
      message: expect.stringMatching(/already uses/),
    });
  });

  it('leaves the combo as it is when its keys come in another order', () => {
    expect(update({ keys: ['LHI', 'LHM'] }).status).toBe('unchanged');
  });

  it('is refused with a reason when the combo could not be drawn or would clash', () => {
    expect(update({ keys: ['LHM'] })).toMatchObject({
      status: 'refused',
      message: 'a combo needs at least two keys',
    });
    expect(update({ keys: ['LHM', 'LHM'] })).toMatchObject({ status: 'refused' });
    expect(update({ keys: ['LHM', 'NOPE'] })).toMatchObject({
      status: 'refused',
      message: 'the board has no key NOPE',
    });
    expect(update({ layers: [] })).toMatchObject({
      status: 'refused',
      message: 'a combo needs at least one layer',
    });
    expect(update({ layers: ['nowhere'] })).toMatchObject({
      status: 'refused',
      message: 'the layout has no layer nowhere',
    });
    expect(update({ timeoutMs: 0 })).toMatchObject({ status: 'refused' });
    // The same keys as the second combo, once the first is on its layer too.
    expect(update({ keys: ['LHR', 'LHM'], layers: ['upper'] })).toMatchObject({
      status: 'refused',
      message: expect.stringMatching(/already uses LHR\+LHM/),
    });
    // The same keys on another layer are another combo.
    expect(update({ keys: ['LHR', 'LHM'] }).status).toBe('landed');
  });

  it('counts a combo with no layers as on every layer when looking for a clash', () => {
    const everywhere: Layout = {
      ...withCombos,
      combos: [
        { id: 'a', keys: ['LHM', 'LHI'], binding: kp('q') },
        { id: 'b', keys: ['LHM', 'LHR'], binding: kp('z'), layers: ['upper'] },
      ],
    };
    const o = applyEdit(everywhere, { kind: 'updateCombo', combo: 1, keys: ['LHM', 'LHI'] });
    expect(o.status).toBe('refused');
  });

  it('changes nothing when what it says is what the combo has', () => {
    for (const change of [
      {},
      { keys: ['LHM', 'LHI'] },
      { layers: ['base'] },
      { binding: kp('q') },
    ]) {
      expect(update(change)).toEqual({
        edit: { kind: 'updateCombo', combo: 0, ...change },
        before: withCombos,
        status: 'unchanged',
      });
    }
    expect(update({ timeoutMs: 80 }, 7).status).toBe('unchanged');
  });
});

describe('typing paths, typing rules and details', () => {
  it("sets one symbol's typing path", () => {
    const entries = [{ producer: 'direct:base/LHM', enabled: false }];
    const o = landed(layout, { kind: 'setTypingPath', symbol: 'a', entries });
    expect(o.layout.typingPaths).toEqual({ a: entries });
  });

  it('has the shift key the key that shifts, which no one sets', () => {
    const shifted = landed(layout, {
      kind: 'bind',
      layer: 'base',
      keys: ['R1'],
      binding: { kind: 'sk', mod: 'LSHIFT' },
    }).layout;
    expect(shifted.keys.shift).toEqual({ key: 'R1', kind: 'sk' });
  });

  it('declares how a capital is typed: its ways, in the order they are tried, each on or off', () => {
    const o = landed(layout, {
      kind: 'setTypingRule',
      rule: 'shift',
      entries: [{ way: 'hold' }, { way: 'sk', enabled: false }],
    });
    // Each way carries its own `enabled`, and what the entries leave out is one more way, on.
    expect(o.layout.typingRules).toEqual({
      shift: [
        { way: 'hold', enabled: true },
        { way: 'sk', enabled: false },
      ],
    });
    expect(o.compiled.shiftWays).toEqual(['hold']);
    expect(o.compiled.doubledWays).toBeNull();
    // A way named once, alone, leaves the other after it, on.
    const alone = landed(layout, {
      kind: 'setTypingRule',
      rule: 'shift',
      entries: [{ way: 'hold' }],
    });
    expect(alone.compiled.shiftWays).toEqual(['hold', 'sk']);
    // A layout that declares nothing has none compiled: it is typed by the engine's own ways.
    expect(compileLayout(layout).shiftWays).toBeNull();
    expect(compileLayout(layout).doubledWays).toBeNull();
  });

  it('declares how doubled letters are typed, apart from the capitals', () => {
    const o = landed(layout, {
      kind: 'setTypingRule',
      rule: 'doubledLetters',
      entries: [{ way: 'tapTwice' }, { way: 'repeatKey' }],
    });
    expect(o.layout.typingRules).toEqual({
      doubledLetters: [
        { way: 'tapTwice', enabled: true },
        { way: 'repeatKey', enabled: true },
      ],
    });
    expect(o.compiled.doubledWays).toEqual(['tapTwice', 'repeatKey']);
    const both = landed(o.layout, {
      kind: 'setTypingRule',
      rule: 'shift',
      entries: [{ way: 'sk' }, { way: 'hold' }],
    });
    expect(Object.keys(both.layout.typingRules ?? {})).toEqual(['doubledLetters', 'shift']);
  });

  it('keeps one way on, and takes the same rule again as no change', () => {
    const refused = applyEdit(layout, {
      kind: 'setTypingRule',
      rule: 'doubledLetters',
      entries: [
        { way: 'repeatKey', enabled: false },
        { way: 'tapTwice', enabled: false },
      ],
    });
    expect(refused.status).toBe('refused');
    const entries = [{ way: 'hold' as const }, { way: 'sk' as const }];
    const once = landed(layout, { kind: 'setTypingRule', rule: 'shift', entries }).layout;
    expect(applyEdit(once, { kind: 'setTypingRule', rule: 'shift', entries }).status).toBe(
      'unchanged',
    );
  });

  it('moves the space key to the key that types a space, once its own does not', () => {
    // The space key declared, L0, types nothing yet: the first key made a space takes its place.
    const moved = landed(layout, { kind: 'bind', layer: 'base', keys: ['R0'], binding: kp(' ') });
    expect(moved.layout.keys.space).toBe('R0');
    // Another key typing a space as well does not move it.
    const both = landed(moved.layout, {
      kind: 'bind',
      layer: 'base',
      keys: ['L0'],
      binding: kp(' '),
    });
    expect(both.layout.keys.space).toBe('R0');
    // Its own binding changed away, the one that still types a space is the space key.
    const away = landed(both.layout, {
      kind: 'bind',
      layer: 'base',
      keys: ['R0'],
      binding: kp('x'),
    });
    expect(away.layout.keys.space).toBe('L0');
  });

  it('takes the shift key away once nothing shifts, and frees its key', () => {
    const shifted = landed(layout, {
      kind: 'bind',
      layer: 'base',
      keys: ['R1'],
      binding: { kind: 'sk', mod: 'LSHIFT' },
    }).layout;
    expect(shifted.keys.shift).toEqual({ key: 'R1', kind: 'sk' });
    expect(keysInUse(shifted).has('R1')).toBe(true);
    const gone = landed(shifted, {
      kind: 'bind',
      layer: 'base',
      keys: ['R1'],
      binding: { kind: 'none' },
    }).layout;
    expect(gone.keys.shift).toBeUndefined();
    // Nothing pins the key to the board any more: it does nothing, and is no shift key.
    expect(keysInUse(gone).has('R1')).toBe(false);
  });

  it('sets the details given and leaves the others', () => {
    const o = landed(layout, { kind: 'setMeta', author: 'Me', languages: [] });
    expect(o.layout).toMatchObject({ name: 'Test', author: 'Me', languages: [] });
  });

  it('sets the link, takes an empty one away, and refuses one that is no http(s) URL', () => {
    const linked = landed(layout, { kind: 'setMeta', link: ' https://example.com/mine ' }).layout;
    expect(linked.link).toBe('https://example.com/mine');
    expect(landed(linked, { kind: 'setMeta', author: 'Me' }).layout.link).toBe(
      'https://example.com/mine',
    );
    expect('link' in landed(linked, { kind: 'setMeta', link: '' }).layout).toBe(false);
    const wrong = applyEdit(linked, { kind: 'setMeta', link: 'example.com' });
    expect(wrong).toMatchObject({ status: 'refused', before: linked });
  });

  it('changes nothing when the details given are the ones the layout has', () => {
    const linked = landed(layout, { kind: 'setMeta', link: 'https://example.com/mine' }).layout;
    for (const meta of [
      { link: ' https://example.com/mine ' },
      { name: 'Test', languages: linked.languages },
    ]) {
      expect(applyEdit(linked, { kind: 'setMeta', ...meta }).status).toBe('unchanged');
    }
    expect(applyEdit(layout, { kind: 'setMeta', link: '  ' }).status).toBe('unchanged');
  });
});

describe('replacing the whole layout', () => {
  const replace = (json: string) => applyEdit(layout, { kind: 'replaceLayout', json });

  it('lands the layout pasted, about no keys', () => {
    const o = replace(JSON.stringify({ ...layout, name: 'Pasted' }));
    expect(o).toMatchObject({ status: 'landed', at: { keys: [] } });
    expect(o.status === 'landed' && o.layout.name).toBe('Pasted');
  });

  it('refuses text that is not JSON, or not a layout', () => {
    expect(replace('nope')).toMatchObject({
      status: 'refused',
      message: expect.stringMatching(/^invalid JSON: /),
    });
    expect(replace('{"name": "x"}')).toMatchObject({ status: 'refused' });
  });
});

describe('every edit', () => {
  it.each<[Edit, RegExp]>([
    [
      { kind: 'bind', layer: 'base', keys: ['LHM'], binding: { kind: 'mo', layer: 'nowhere' } },
      /nowhere/,
    ],
    [{ kind: 'addCombo', layer: 'base', keys: ['LHM', 'NOPE'], binding: kp('q') }, /NOPE/],
    // A board that cannot be built is refused like any layout that cannot be drawn, not thrown.
    [
      { kind: 'replaceLayout', json: JSON.stringify({ ...layout, geometry: { preset: 'nope' } }) },
      /Unknown geometry preset: nope/,
    ],
  ])(
    'is refused with the compile error when the layout it would leave cannot be drawn: %o',
    (edit, error) => {
      expect(applyEdit(layout, edit)).toMatchObject({
        status: 'refused',
        before: layout,
        message: expect.stringMatching(error),
      });
    },
  );

  it('leaves the layout it was given as it was', () => {
    const before = JSON.stringify(layout);
    landed(layout, { kind: 'send', layer: 'base', toLayer: 'upper', keys: ['LHM'], mode: 'move' });
    landed(layout, { kind: 'removeLayer', layer: 'upper' });
    expect(JSON.stringify(layout)).toBe(before);
  });

  it.each<Edit>([
    { kind: 'bind', layer: 'base', keys: [], binding: kp('x') },
    { kind: 'bind', layer: 'nowhere', keys: ['LHM'], binding: kp('x') },
    { kind: 'swap', layer: 'base', from: 'LHM', to: 'LHM' },
    { kind: 'copy', layer: 'base', from: 'LHM', to: 'LHM' },
    { kind: 'send', layer: 'base', toLayer: 'base', keys: ['LHM'], mode: 'move' },
    { kind: 'send', layer: 'base', toLayer: 'nowhere', keys: ['LHM'], mode: 'move' },
    { kind: 'removeLayer', layer: 'nowhere' },
    { kind: 'duplicateLayer', layer: 'nowhere' },
    { kind: 'renameLayer', layer: 'upper', name: ' Upper ' },
    { kind: 'renameLayer', layer: 'upper', name: '  ' },
    { kind: 'colorLayer', layer: 'upper', color: undefined },
    { kind: 'moveLayer', layer: 'base', to: 1 },
    { kind: 'moveLayer', layer: 'upper', to: 0 },
    { kind: 'moveLayer', layer: 'upper', to: 1 },
    { kind: 'moveLayer', layer: 'upper', to: 2 },
    { kind: 'removeCombo', combo: 0 },
    { kind: 'updateCombo', combo: 0 },
  ])('changes nothing when there is nothing to change: %o', (edit) => {
    const o: EditOutcome = applyEdit(layout, edit);
    expect(o).toEqual({ edit, before: layout, status: 'unchanged' });
  });
});

describe('conditional layers', () => {
  // Three layers above the base, as Numbers, Symbols and Extras.
  const four: Layout = {
    ...layout,
    layers: [
      ...layout.layers,
      { id: 'side', name: 'Side', bindings: { '*': { kind: 'trans' } } },
      { id: 'both', name: 'Both', bindings: { '*': { kind: 'trans' } } },
    ],
  };
  const refusal = (l: Layout, edit: Edit) => {
    const o = applyEdit(l, edit);
    return o.status === 'refused' ? o.message : o.status;
  };

  it('brings a layer on while others are, changes what it waits for, and goes', () => {
    const added = landed(four, {
      kind: 'addConditionalLayer',
      if: ['upper', 'side'],
      then: 'both',
    });
    expect(added.layout.conditionalLayers).toEqual([{ if: ['upper', 'side'], then: 'both' }]);
    expect(added.at).toEqual({ layer: 'both' });
    const changed = landed(added.layout, {
      kind: 'updateConditionalLayer',
      condition: 0,
      if: ['side'],
    });
    expect(changed.layout.conditionalLayers).toEqual([{ if: ['side'], then: 'both' }]);
    expect(
      applyEdit(changed.layout, { kind: 'updateConditionalLayer', condition: 0, if: ['side'] })
        .status,
    ).toBe('unchanged');
    const gone = landed(changed.layout, { kind: 'removeConditionalLayer', condition: 0 });
    expect(gone.layout.conditionalLayers).toBeUndefined();
  });

  it('refuses one that waits for nothing, for itself, for the base layer or another conditional one', () => {
    const add = (when: string[], then: string): Edit => ({
      kind: 'addConditionalLayer',
      if: when,
      then,
    });
    expect(refusal(four, add(['upper'], 'base'))).toMatch(/base layer is always on/);
    expect(refusal(four, add([], 'both'))).toMatch(/one layer at least/);
    expect(refusal(four, add(['both'], 'both'))).toMatch(/cannot wait for itself/);
    expect(refusal(four, add(['base', 'upper'], 'both'))).toMatch(/waiting for nothing/);
    expect(refusal(four, add(['upper', 'side', 'a', 'b', 'c'], 'both'))).toMatch(
      /4 layers at most/,
    );
    const one = landed(four, add(['upper'], 'both')).layout;
    expect(refusal(one, add(['both'], 'side'))).toMatch(/Both comes on by a condition itself/);
    expect(refusal(one, add(['side'], 'upper'))).toMatch(/a condition waits for Upper/);
    // One condition per layer: ZMK brings it on while any holds, the analysis would take one.
    expect(refusal(one, add(['upper'], 'both'))).toMatch(/Both comes on by a condition already/);
    expect(refusal(one, add(['side'], 'both'))).toMatch(/Both comes on by a condition already/);
    expect(refusal(four, add(['upper', 'nowhere'], 'both'))).toMatch(/unknown layer nowhere/);
  });

  it('waits for each layer once, however often it is named', () => {
    const added = landed(four, {
      kind: 'addConditionalLayer',
      if: ['upper', 'side', 'upper'],
      then: 'both',
    });
    expect(added.layout.conditionalLayers).toEqual([{ if: ['upper', 'side'], then: 'both' }]);
  });

  it('refuses through a change what it refuses when added, and leaves a condition not there', () => {
    const one = landed(four, { kind: 'addConditionalLayer', if: ['upper'], then: 'both' }).layout;
    const update = (change: { if?: string[]; then?: string }): Edit => ({
      kind: 'updateConditionalLayer',
      condition: 0,
      ...change,
    });
    expect(refusal(one, update({ then: 'base' }))).toMatch(/base layer is always on/);
    expect(refusal(one, update({ if: ['both'] }))).toMatch(/Both cannot wait for itself/);
    expect(refusal(one, update({ if: [] }))).toMatch(/one layer at least/);
    expect(refusal(one, { kind: 'updateConditionalLayer', condition: 3, if: ['side'] })).toBe(
      'unchanged',
    );
    expect(refusal(one, { kind: 'removeConditionalLayer', condition: 3 })).toBe('unchanged');
  });

  it('offers a condition the layout takes, and none once no layer is free', () => {
    expect(freeCondition(layout)).toBeNull();
    // The latest layer comes on, above the one it waits for.
    expect(freeCondition(four)).toEqual({ if: ['upper'], then: 'both' });
    // A layer a key reaches would come on no other way: one nothing reaches goes first.
    const reached = landed(four, {
      kind: 'bind',
      layer: 'base',
      keys: ['L0'],
      binding: { kind: 'mo', layer: 'both' },
    }).layout;
    expect(freeCondition(reached)).toEqual({ if: ['upper'], then: 'side' });
    // A morph that only tests a layer does not bring it on.
    const tested = landed(four, {
      kind: 'bind',
      layer: 'base',
      keys: ['L0'],
      binding: { kind: 'layer_morph', layers: ['both'], active: kp('x'), inactive: kp('y') },
    }).layout;
    expect(freeCondition(tested)).toEqual({ if: ['upper'], then: 'both' });
    // The layer still cannot go while the morph tests it.
    expect(refusal(tested, { kind: 'removeLayer', layer: 'both' })).toMatch(/still reached from/);
    // Extras waits for Numbers and Symbols, so neither comes on by a condition: Accents does.
    const off: Binding = { kind: 'trans' };
    const defaults: Layout = {
      ...layout,
      layers: [
        layout.layers[0],
        ...['num', 'sym', 'accents', 'extras'].map((id) => ({ id, bindings: { '*': off } })),
      ],
      conditionalLayers: [{ if: ['num', 'sym'], then: 'extras' }],
    };
    expect(freeCondition(defaults)).toEqual({ if: ['num'], then: 'accents' });
    const second = landed(defaults, {
      kind: 'addConditionalLayer',
      if: ['num'],
      then: 'accents',
    }).layout;
    expect(freeCondition(second)).toBeNull();
  });
});

describe('changing the board', () => {
  it('goes to another preset that keeps every key in use, the new keys empty', () => {
    const o = landed(layout, { kind: 'setGeometry', geometry: { preset: '3x5+3' } });
    expect(o.compiled.keys.length).toBe(36);
    expect(o.compiled.keyIndex.has('L2')).toBe(true);
    expect(keyBinding(o.layout, 0, 'L2')).toBeUndefined();
  });

  it('takes away keys that are Transparent or None on every layer, and their entries with them', () => {
    const withNone: Layout = {
      ...layout,
      layers: [
        { ...layout.layers[0], bindings: { ...layout.layers[0].bindings, RHP: { kind: 'none' } } },
        layout.layers[1],
      ],
    };
    const board = geometryWithKeys(withNone, { remove: ['RHP'] });
    const o = landed(withNone, { kind: 'setGeometry', geometry: board });
    expect(o.compiled.keyIndex.has('RHP')).toBe(false);
    expect(o.compiled.keys.length).toBe(33);
    expect(o.layout.layers[0].bindings.RHP).toBeUndefined();
  });

  it('refuses to take away a key that does something, naming why', () => {
    const o = applyEdit(layout, {
      kind: 'setGeometry',
      geometry: geometryWithKeys(layout, { remove: ['LHM'] }),
    });
    expect(o).toMatchObject({
      status: 'refused',
      message: /LHM is still used: it does something on Base/,
    });
  });

  it('refuses the space key, a combo key and a preset that drops what is used', () => {
    expect(keysInUse(layout).get('L0')).toBe('it is the space key');
    const withCombo: Layout = {
      ...layout,
      combos: [{ id: 'c', keys: ['RHI', 'RHM'], binding: kp('z'), layers: ['base'] }],
    };
    expect(keysInUse(withCombo).get('RHI')).toBe('a combo uses it');
    // A row-stagger board has no second thumb: a key on it would go.
    const onL1: Layout = {
      ...layout,
      layers: [
        { ...layout.layers[0], bindings: { ...layout.layers[0].bindings, L1: kp('x') } },
        layout.layers[1],
      ],
    };
    expect(applyEdit(onL1, { kind: 'setGeometry', geometry: { preset: 'ansi' } })).toMatchObject({
      status: 'refused',
      message: /L1 is still used/,
    });
  });

  it('offers the places a preset of its kind has and the board lacks', () => {
    const ids = addableKeys(layout).map((k) => k.id);
    expect(ids).toContain('L2');
    expect(ids).toContain('LHO');
    expect(ids).not.toContain('LHM');
    const added = landed(layout, {
      kind: 'setGeometry',
      geometry: geometryWithKeys(layout, {
        add: addableKeys(layout).filter((k) => k.id === 'LHO'),
      }),
    });
    expect(added.compiled.keyIndex.has('LHO')).toBe(true);
  });

  it.each(['4x6+5', '3x6+3'])('restores the thumb angle and preset for %s', (preset) => {
    const board = { ...layout, geometry: { preset } };
    const edited = { ...board, geometry: geometryWithKeys(board, { remove: ['L2', 'R2'] }) };
    const add = addableKeys(edited).filter((k) => k.id === 'L2' || k.id === 'R2');
    expect(geometryWithKeys(edited, { add })).toEqual({ preset });
  });

  it('is the preset again when the keys are the preset, and keeps the name of a custom board', () => {
    const withNone: Layout = {
      ...layout,
      layers: [
        { ...layout.layers[0], bindings: { ...layout.layers[0].bindings, RHP: { kind: 'none' } } },
        layout.layers[1],
      ],
    };
    const smaller = landed(withNone, {
      kind: 'setGeometry',
      geometry: geometryWithKeys(withNone, { remove: ['RHP'] }),
    });
    expect('custom' in smaller.layout.geometry).toBe(true);
    const back = geometryWithKeys(smaller.layout, {
      add: addableKeys(smaller.layout).filter((k) => k.id === 'RHP'),
    });
    expect(back).toEqual({ preset: '3x5+2' });
    const named: Layout = {
      ...smaller.layout,
      geometry: { ...(smaller.layout.geometry as { custom: never[] }), name: 'Mine' },
    };
    expect(geometryWithKeys(named, { remove: ['RHB'] })).toMatchObject({ name: 'Mine' });
  });

  it('keeps a key that a default, or an activator, gives something to do', () => {
    const byDefault: Layout = {
      ...layout,
      layers: [layout.layers[0], { ...layout.layers[1], bindings: { '*': kp('x') } }],
    };
    expect(keysInUse(byDefault).get('RHP')).toMatch(/gives it what it does by default/);
    const reached: Layout = {
      ...layout,
      activators: { upper: [{ via: 'key:base/RHP' }] },
    };
    expect(keysInUse(reached).get('RHP')).toBe('a layer is reached by it');
  });

  it('is not the preset when a key says more than the preset does', () => {
    const smaller = landed(layout, {
      kind: 'setGeometry',
      geometry: geometryWithKeys(layout, { remove: ['RHP'] }),
    });
    const keys = (smaller.layout.geometry as { custom: { id: string; finger: string }[] }).custom;
    const fingered: Layout = {
      ...smaller.layout,
      geometry: {
        ...(smaller.layout.geometry as { custom: never[] }),
        custom: keys.map((k) => (k.id === 'LHM' ? { ...k, finger: 'LI' } : k)) as never[],
      },
    };
    const back = geometryWithKeys(fingered, {
      add: addableKeys(fingered).filter((k) => k.id === 'RHP'),
    });
    expect('custom' in back).toBe(true);
  });

  it('gives a key it gains nothing to do where a layer has a default that does something', () => {
    const byDefault: Layout = {
      ...layout,
      layers: [
        { ...layout.layers[0], bindings: { ...layout.layers[0].bindings, '*': kp('x') } },
        layout.layers[1],
      ],
    };
    const o = landed(byDefault, { kind: 'setGeometry', geometry: { preset: '3x5+3' } });
    expect(o.layout.layers[0].bindings.L2).toEqual({ kind: 'none' });
    expect(o.layout.layers[1].bindings.L2).toBeUndefined();
  });

  it('changes nothing for the board it has', () => {
    expect(applyEdit(layout, { kind: 'setGeometry', geometry: { preset: '3x5+2' } }).status).toBe(
      'unchanged',
    );
  });
});
