import { describe, expect, it } from 'vitest';
import { normalizeText } from '../corpus/normalize.js';
import { producibleSymbols } from '../lang/coverage.js';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout, Mod } from '../layout/types.js';
import { explain, simulate } from './resolver.js';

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
