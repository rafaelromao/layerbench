import type { AnalysisSettings, CompiledLayout, Layout, RuleSet } from '@layerbench/core';
import { toCanonicalJson } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import type { ReportDTO } from '../../engine/protocol.js';
import type { LastEdit } from '../edit/reducer.js';
import { estimateFor, landedFrom, type Made, shownReport } from './shown-report.js';

/**
 * Which numbers Analyze shows while its layout is edited. The rows hold the rules as they stood
 * inline in `Workbench.tsx` before they were taken out of it; each outcome is what that code gave.
 */

/** A layout with this name and nothing else the rules read: they compare layouts by identity. */
const layoutNamed = (name: string): Layout => ({
  format: 'layerbench/layout@1',
  name,
  geometry: { preset: 'fixture' },
  keys: { space: 'k0' },
  layers: [{ id: 'base', bindings: {} }],
});
const rulesNamed = (name: string) => ({ name }) as unknown as RuleSet;
const settingsOn = (rules: RuleSet) => ({ rules }) as unknown as AnalysisSettings;
const reportKeyed = (key: string, provisional = false) =>
  ({ key, provisional }) as unknown as ReportDTO;

const before = layoutNamed('Before');
const now = layoutNamed('Now');
/** Written anew to the content `now` has: another object. */
const nowAgain = layoutNamed('Now');
const rules = rulesNamed('ours');
const otherRules = rulesNamed('theirs');
const settings = settingsOn(rules);
const otherSettings = settingsOn(otherRules);
const landedReport = reportKeyed('landed');
const estimateReport = reportKeyed('estimate', true);
const analysisReport = reportKeyed('analysis');

const made = <S extends AnalysisSettings | null>(
  report: ReportDTO,
  layout: Layout,
  on: S,
): Made<S> => ({ report, layout, settings: on });

describe('shownReport', () => {
  const rows: {
    name: string;
    read?: boolean;
    landed: Made | null;
    estimate: Made<AnalysisSettings> | null;
    report?: ReportDTO | null;
    want: ReturnType<typeof shownReport>;
  }[] = [
    {
      name: 'the report landed for this layout and these settings: current',
      landed: made(landedReport, now, settings),
      estimate: null,
      want: { shown: landedReport, current: true, provisional: false, stale: false, rules },
    },
    {
      name: 'a report landed for a layout of the same content, another object: not current, stale',
      landed: made(landedReport, nowAgain, settings),
      estimate: null,
      want: { shown: landedReport, current: false, provisional: false, stale: true, rules },
    },
    {
      name: 'a report landed for other settings: shown, stale, rated on its own rules',
      landed: made(landedReport, now, otherSettings),
      estimate: null,
      want: {
        shown: landedReport,
        current: false,
        provisional: false,
        stale: true,
        rules: otherRules,
      },
    },
    {
      name: 'an estimate of this layout while the last report is of the one before: provisional',
      landed: made(landedReport, before, settings),
      estimate: made(estimateReport, now, settings),
      want: { shown: estimateReport, current: false, provisional: true, stale: false, rules },
    },
    {
      name: 'an estimate on other settings, of this layout: still provisional, on its rules',
      landed: made(landedReport, before, settings),
      estimate: made(estimateReport, now, otherSettings),
      want: {
        shown: estimateReport,
        current: false,
        provisional: true,
        stale: false,
        rules: otherRules,
      },
    },
    {
      name: 'an estimate of this layout when its analysis has landed: the analysis',
      landed: made(landedReport, now, settings),
      estimate: made(estimateReport, now, settings),
      want: { shown: landedReport, current: true, provisional: false, stale: false, rules },
    },
    {
      name: 'an estimate of another layout: left aside, the last report shown stale',
      landed: made(landedReport, before, settings),
      estimate: made(estimateReport, before, settings),
      want: { shown: landedReport, current: false, provisional: false, stale: true, rules },
    },
    {
      name: 'nothing landed yet: the analysis as it is, stale, with no rules known',
      landed: null,
      estimate: null,
      report: analysisReport,
      want: {
        shown: analysisReport,
        current: false,
        provisional: false,
        stale: true,
        rules: undefined,
      },
    },
    {
      name: 'nothing at all: nothing shown, not stale',
      landed: null,
      estimate: null,
      report: null,
      want: { shown: null, current: false, provisional: false, stale: false, rules: undefined },
    },
    {
      name: 'the rule set not read: nothing shown, the rest as when read',
      read: false,
      landed: made(landedReport, now, settings),
      estimate: null,
      want: { shown: null, current: true, provisional: false, stale: false, rules },
    },
    {
      name: 'the rule set not read, an estimate of this layout: nothing shown, still provisional',
      read: false,
      landed: made(landedReport, before, settings),
      estimate: made(estimateReport, now, settings),
      want: { shown: null, current: false, provisional: true, stale: false, rules },
    },
    {
      name: 'a report landed before any settings were read: on no rules',
      landed: made(landedReport, now, null),
      estimate: null,
      want: {
        shown: landedReport,
        current: false,
        provisional: false,
        stale: true,
        rules: undefined,
      },
    },
  ];

  it.each(rows)('$name', ({ read = true, landed, estimate, report = analysisReport, want }) => {
    expect(shownReport({ read, layout: now, settings, report, landed, estimate })).toEqual(want);
  });

  it('is current at once for the very layout Undo brings back, as its report landed', () => {
    const landed = made(landedReport, before, settings);
    // An edit to `now`, whose analysis has not landed, then Undo: `before` is in hand again.
    expect(
      shownReport({
        read: true,
        layout: before,
        settings,
        report: landedReport,
        landed,
        estimate: null,
      }),
    ).toMatchObject({ shown: landedReport, current: true, stale: false });
  });
});

describe('landedFrom', () => {
  it('lands a finished report, with the layout and settings it came for', () => {
    expect(landedFrom(landedReport, now, settings)).toEqual({
      report: landedReport,
      layout: now,
      settings,
    });
    expect(landedFrom(landedReport, now, settings)?.layout).toBe(now);
  });

  it('lands no provisional report', () => {
    expect(landedFrom(estimateReport, now, settings)).toBeNull();
  });

  it('lands nothing for no report: while a rule set is read, or beside an error', () => {
    expect(landedFrom(null, now, settings)).toBeNull();
    expect(landedFrom(null, now, null)).toBeNull();
  });
});

describe('estimateFor', () => {
  /** The compiled layout's indices the estimate reads: the base layer and two keys. */
  const compiled = {
    layerIndex: new Map([
      ['base', 0],
      ['upper', 1],
    ]),
    keyIndex: new Map([
      ['LHM', 3],
      ['LHI', 4],
    ]),
  } as unknown as CompiledLayout;
  const swapped = (edit: Record<string, unknown>, from = before): LastEdit =>
    ({
      status: 'landed',
      edit: { kind: 'swap', layer: 'base', from: 'LHM', to: 'LHI', ...edit },
      before: from,
      layout: now,
    }) as unknown as LastEdit;
  const landed = made(landedReport, before, settings);

  it('re-scores a swap within one layer from the report of the layout it was made on', () => {
    expect(estimateFor(swapped({}), landed, settings, compiled, now)).toEqual({
      baseKey: 'landed',
      layout: toCanonicalJson(now),
      layerIdx: 0,
      posA: 3,
      posB: 4,
      settings,
    });
  });

  it.each([
    ['no edit', null],
    ['a refused swap', { ...swapped({}), status: 'refused', message: 'no' } as unknown as LastEdit],
    ['a copy', swapped({ kind: 'copy' })],
    ['a swap across layers', swapped({ toLayer: 'upper' })],
    ['a swap made on another layout than the report is of', swapped({}, now)],
    [
      'a swap made on a layout of the same content, another object',
      swapped({}, layoutNamed('Before')),
    ],
    ['a layer the layout does not have', swapped({ layer: 'gone' })],
    ['a key the layout does not have', swapped({ to: 'RHM' })],
  ])('re-scores nothing for %s', (_name, lastEdit) => {
    expect(estimateFor(lastEdit, landed, settings, compiled, now)).toBeNull();
  });

  it('re-scores nothing with no report landed, or one made on other settings, or none read', () => {
    expect(estimateFor(swapped({}), null, settings, compiled, now)).toBeNull();
    expect(estimateFor(swapped({}), landed, otherSettings, compiled, now)).toBeNull();
    const landedOnNone = made(landedReport, before, null);
    expect(estimateFor(swapped({}), landedOnNone, null, compiled, now)).toBeNull();
  });
});
