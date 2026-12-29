import type { AnalysisSettings, Layout } from '@layerbench/core';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ReportDTO } from '../../engine/protocol.js';
import { changeBetween, changesAfter, typeAlike, useLastChange } from './last-change.js';

const layoutTyping = (symbol: string, meta: Partial<Layout> = {}): Layout => ({
  format: 'layerbench/layout@1',
  name: 'A layout',
  geometry: { preset: '3x5+2' },
  keys: { space: 'L1' },
  layers: [{ id: 'base', name: 'Base', bindings: { LHI: { kind: 'kp', symbol } } }],
  ...meta,
});
const settings = {} as AnalysisSettings;
const otherSettings = {} as AnalysisSettings;

const report = (effort: number, sfb: number, untyped: string[] = []) =>
  ({
    results: [
      { id: 'effort', label: 'Effort', value: effort, unit: 'raw' },
      { id: 'sfb', label: 'Same finger bigrams', value: sfb, unit: 'percent' },
    ],
    coverage: { unproducible: untyped.map((s) => [s, 1]), softDropped: [], excludedByCase: [] },
  }) as unknown as ReportDTO;

const t = layoutTyping('t');
const d = layoutTyping('d');

describe('changeBetween', () => {
  it('has Effort and SFB before and after, as they are written everywhere else', () => {
    const { numbers } = changeBetween(report(85.456, 0.781), report(83.761, 0.684));
    expect(numbers.map(({ label, from, to }) => [label, from, to])).toEqual([
      ['Effort', '85.46', '83.76'],
      ['SFB', '0.78%', '0.68%'],
    ]);
  });

  it('leaves out a number that reads the same', () => {
    const { numbers } = changeBetween(report(85.461, 0.78), report(85.459, 0.68));
    expect(numbers.map((n) => n.id)).toEqual(['sfb']);
  });

  it('says which characters of the text are typed no more, and which are now', () => {
    const change = changeBetween(report(85, 1, ['-', 'é']), report(83, 1, ['c', 'é']));
    expect(change).toMatchObject({ lost: ['c'], gained: ['-'] });
  });
});

describe('typeAlike', () => {
  it('goes by what is typed, not by what names or describes the layout', () => {
    expect(typeAlike(t, layoutTyping('t', { name: 'Another', description: 'New' }))).toBe(true);
    expect(typeAlike(t, d)).toBe(false);
  });
});

describe('changesAfter', () => {
  const first = changesAfter(
    { basis: null, change: null },
    { report: report(85, 1), layout: t, settings },
  );
  const second = changesAfter(first, { report: report(83, 1), layout: d, settings });

  it('has none for the first analysis, and one for an edit of it', () => {
    expect(first.change).toBeNull();
    expect(second.change?.numbers).toMatchObject([{ from: '85.00', to: '83.00' }]);
  });

  it('keeps the last change through a new name', () => {
    const named = { report: report(83, 1), layout: layoutTyping('d', { name: 'Mine' }), settings };
    expect(changesAfter(second, named).change).toBe(second.change);
  });

  it('starts again on another text or other rules, whose numbers do not compare', () => {
    const other = { report: report(60, 2), layout: d, settings: otherSettings };
    expect(changesAfter(second, other).change).toBeNull();
  });
});

describe('useLastChange', () => {
  it('follows an edit, a swap’s estimate and Undo', () => {
    const before = report(85, 1);
    const view = renderHook((props) => useLastChange(props), {
      initialProps: { shown: before, current: true, provisional: false, layout: t, settings },
    });
    expect(view.result.current).toBeNull();

    // An estimate is a change from the last analysis, before its own lands.
    act(() =>
      view.rerender({
        shown: report(84, 1),
        current: false,
        provisional: true,
        layout: d,
        settings,
      }),
    );
    expect(view.result.current?.numbers).toMatchObject([{ from: '85.00', to: '84.00' }]);
    act(() =>
      view.rerender({
        shown: report(83, 1),
        current: true,
        provisional: false,
        layout: d,
        settings,
      }),
    );
    expect(view.result.current?.numbers).toMatchObject([{ from: '85.00', to: '83.00' }]);

    act(() =>
      view.rerender({ shown: before, current: true, provisional: false, layout: t, settings }),
    );
    expect(view.result.current?.numbers).toMatchObject([{ from: '83.00', to: '85.00' }]);
  });
});
