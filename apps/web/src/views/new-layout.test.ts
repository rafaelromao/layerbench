import {
  analyze,
  compileLayout,
  explain,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { newLayout } from './new-layout.js';

describe('a new layout', () => {
  it('holds Shift on the home row without losing the Qwerty letter', () => {
    const layout = newLayout({
      name: 'Mine',
      geometry: '3x5+2',
      start: 'qwerty',
      defaultLayers: true,
    });
    expect(layout.layers[0].bindings.LHI).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'kp', symbol: 'f' },
      hold: { kind: 'mod', mod: 'LSHIFT' },
    });
  });

  it('gives both home rows modifiers even on an empty start', () => {
    const layout = newLayout({
      name: 'Mine',
      geometry: '3x5+2',
      start: 'empty',
      defaultLayers: true,
    });
    for (const hand of ['L', 'R']) {
      for (const [finger, mod] of [
        ['P', 'LGUI'],
        ['R', 'LCTRL'],
        ['M', 'LALT'],
        ['I', 'LSHIFT'],
      ]) {
        expect(layout.layers[0].bindings[`${hand}H${finger}`]).toEqual({
          kind: 'hold_tap',
          tap: { kind: 'none' },
          hold: { kind: 'mod', mod },
        });
      }
    }
  });

  it('puts a one-shot Shift on the right thumb', () => {
    const layout = newLayout({
      name: 'Mine',
      geometry: '3x5+2',
      start: 'qwerty',
      defaultLayers: true,
    });
    expect(layout.layers[0].bindings.R1).toEqual({ kind: 'sk', mod: 'LSHIFT' });
    expect(layout.keys.shift).toEqual({ key: 'R1', kind: 'sk' });
  });

  it('puts Shift on the Symbols tap when there is only one thumb per hand', () => {
    const layout = newLayout({
      name: 'Mine',
      geometry: '23332+1',
      start: 'qwerty',
      defaultLayers: true,
    });
    expect(layout.layers[0].bindings.R0).toEqual({
      kind: 'hold_tap',
      tap: { kind: 'sk', mod: 'LSHIFT' },
      hold: { kind: 'mo', layer: 'sym' },
    });
    expect(layout.keys.shift).toEqual({ key: 'R0', kind: 'sk' });
  });

  it('types a capital and reaches Accents on every board', () => {
    for (const geometry of GEOMETRY_PRESET_IDS) {
      const layout = newLayout({ name: 'Mine', geometry, start: 'qwerty', defaultLayers: true });
      const result = explain(compileLayout(layout), 'A', { caseMode: 'model', crossWord: 'reset' });
      expect(result.steps.map((step) => step.symbols).join(''), geometry).toBe('A');
      const accent = explain(compileLayout(layout), 'ñ', { caseMode: 'model', crossWord: 'reset' });
      expect(accent.steps.map((step) => step.symbols).join(''), geometry).toBe('ñ');
    }
  });

  it('sets the right thumb Shift only where there is no space bar', () => {
    for (const geometry of GEOMETRY_PRESET_IDS) {
      const board = getGeometryPreset(geometry);
      const layout = newLayout({ name: 'Mine', geometry, start: 'empty', defaultLayers: true });
      const shift =
        board.family === 'rowstagger'
          ? undefined
          : board.keys.some((k) => k.id === 'R1')
            ? 'R1'
            : 'R0';
      expect(layout.keys.shift, geometry).toEqual(shift ? { key: shift, kind: 'sk' } : undefined);
      for (const hand of ['L', 'R']) {
        for (const [finger, mod] of [
          ['P', 'LGUI'],
          ['R', 'LCTRL'],
          ['M', 'LALT'],
          ['I', 'LSHIFT'],
        ]) {
          const id = `${hand}H${finger}`;
          if (!board.keys.some((k) => k.id === id)) continue;
          expect(layout.layers[0].bindings[id], `${geometry} ${id}`).toEqual({
            kind: 'hold_tap',
            tap: { kind: 'none' },
            hold: { kind: 'mod', mod },
          });
        }
      }
    }
  });

  it('keeps lowercase Effort and SFB unchanged on every board', () => {
    for (const geometry of GEOMETRY_PRESET_IDS) {
      const layout = newLayout({ name: 'Mine', geometry, start: 'qwerty', defaultLayers: true });
      const bindings = { ...layout.layers[0].bindings };
      for (const [id, b] of Object.entries(bindings)) {
        if (b.kind === 'hold_tap' && b.hold.kind === 'mod') bindings[id] = b.tap;
        else if (b.kind === 'hold_tap' && b.tap.kind === 'sk')
          bindings[id] = { ...b, tap: { kind: 'none' } };
        else if (b.kind === 'sk') delete bindings[id];
      }
      const { shift: _shift, ...keys } = layout.keys;
      const before = {
        ...layout,
        keys,
        layers: [{ ...layout.layers[0], bindings }, ...layout.layers.slice(1)],
      };
      const oldReport = analyze(before, 'a sad dad and a lad', { caseMode: 'fold' });
      const newReport = analyze(layout, 'a sad dad and a lad', { caseMode: 'fold' });
      for (const id of ['effort', 'sfb']) {
        expect(newReport.results.find((r) => r.id === id)?.value, `${geometry} ${id}`).toBe(
          oldReport.results.find((r) => r.id === id)?.value,
        );
      }
    }
  });

  // Its maker states no language yet: it is for English until they do, as an import is.
  it('is for English, empty or from Qwerty, with the default layers or without', () => {
    for (const start of ['empty', 'qwerty'] as const) {
      for (const defaultLayers of [false, true]) {
        const layout = newLayout({ name: 'Mine', geometry: '3x5+2', start, defaultLayers });
        expect(layout.languages, `${start} ${defaultLayers}`).toEqual(['en']);
      }
    }
  });
});
