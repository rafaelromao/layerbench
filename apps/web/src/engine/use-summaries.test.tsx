import {
  type AnalysisSettings,
  bundledLayout,
  DEFAULT_SETTINGS,
  getPreset,
  type Layout,
} from '@layerbench/core';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisClient, ReportDTO } from './protocol.js';
import {
  compareBy,
  type LayoutSummary,
  type Sortable,
  type SortKey,
  type SummaryEntry,
} from './use-summaries.js';

const OPTS: AnalysisSettings = {
  ...DEFAULT_SETTINGS,
  corpus: 'en-general',
  sample: 10_000,
  rules: getPreset('layouts_doc'),
};

const CONTEXT = 'en-general, layouts_doc';

const QWERTY = { key: 'qwerty', layout: bundledLayout('qwerty') as Layout };
const COLEMAK = { key: 'colemak', layout: bundledLayout('colemak') as Layout };
const ENTRIES = [QWERTY];

/** A report with only what a summary reads: Effort, SFB, and nothing left untyped. */
function report(effort: number, sfb: number): ReportDTO {
  return {
    results: [
      { id: 'effort', value: effort },
      { id: 'sfb', value: sfb },
    ],
    coverage: { unproducible: [] },
    stats: { symbols: 1000 },
  } as unknown as ReportDTO;
}

function summary(effort: number, sfb: number): LayoutSummary {
  return { effort, sfb, skipped: 0, missing: [] };
}

/** A client whose answers the test hands out, one analysis at a time. */
function client(): { client: AnalysisClient; answer: (r: ReportDTO) => void; asked: () => number } {
  const waiting: ((r: ReportDTO) => void)[] = [];
  let asked = 0;
  const c = {
    corpusKey: async (id: string) => id,
    peek: async () => null,
    analyze: () => {
      asked++;
      return new Promise<ReportDTO>((resolve) => waiting.push(resolve));
    },
  } as unknown as AnalysisClient;
  return { client: c, answer: (r) => waiting.shift()?.(r), asked: () => asked };
}

/** What an earlier visit left in this browser, written as it would have. */
async function remembered(context: string, entries: [string, LayoutSummary][]): Promise<void> {
  const { rememberSummary } = await import('./ranking-memory.js');
  for (const [key, s] of entries) rememberSummary(context, key, s);
}

/**
 * The hook module keeps this page's own results in memory, so each test imports it afresh: a new
 * visit, with only what the browser stored. `renders` gets what each render returned, the first
 * one included, which a test reading the hook after its effects would never see.
 */
async function freshHook(
  c: AnalysisClient,
  entries: SummaryEntry[] = ENTRIES,
  context = CONTEXT,
  renders: Map<string, LayoutSummary>[] = [],
) {
  vi.resetModules();
  const { useSummaries } = await import('./use-summaries.js');
  const { AnalysisClientProvider } = await import('./client-context.js');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AnalysisClientProvider client={c}>{children}</AnalysisClientProvider>
  );
  return renderHook(
    () => {
      const result = useSummaries(entries, OPTS, context);
      renders.push(result.summaries);
      return result;
    },
    { wrapper },
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true });
});

describe('scores kept between visits', () => {
  it('shows the last visit’s scores at once, and checks them again in the background', async () => {
    const first = client();
    const visit = await freshHook(first.client);
    expect(visit.result.current.pending).toBe(1);
    await waitFor(() => expect(first.asked()).toBe(1));
    first.answer(report(10, 1.5));
    await waitFor(() => expect(visit.result.current.pending).toBe(0));
    visit.unmount();

    // The next visit has the score before anything is analyzed, and still analyzes again.
    const second = client();
    const again = await freshHook(second.client);
    expect(again.result.current.pending).toBe(0);
    expect(again.result.current.summaries.get('qwerty')?.effort).toBe(10);
    await waitFor(() => expect(second.asked()).toBe(1));

    // The same numbers change nothing; different ones replace what was shown.
    const shown = again.result.current.summaries;
    second.answer(report(10, 1.5));
    await vi.advanceTimersByTimeAsync(50);
    expect(again.result.current.summaries).toBe(shown);
    again.unmount();

    const third = client();
    const later = await freshHook(third.client);
    await waitFor(() => expect(third.asked()).toBe(1));
    third.answer(report(12, 2));
    await waitFor(() => expect(later.result.current.summaries.get('qwerty')?.effort).toBe(12));
  });

  it('has them from the very first render, so the list never shows in another order', async () => {
    await remembered(CONTEXT, [['qwerty', summary(10, 1.5)]]);
    const renders: Map<string, LayoutSummary>[] = [];
    await freshHook(client().client, ENTRIES, CONTEXT, renders);
    expect(renders[0].get('qwerty')?.effort).toBe(10);
  });

  it('shows a layout’s score while its document is still being read', async () => {
    await remembered(CONTEXT, [['c:mine', summary(8, 1)]]);
    const c = client();
    const visit = await freshHook(c.client, [QWERTY, { key: 'c:mine', layout: null }]);
    expect(visit.result.current.summaries.get('c:mine')?.effort).toBe(8);
    // Only the layout it has is counted as waiting, and only that one is analyzed.
    expect(visit.result.current.pending).toBe(1);
    await waitFor(() => expect(c.asked()).toBe(1));
  });

  it('keeps the scores of another text or rule set apart', async () => {
    await remembered('pt-br-general, layouts_doc', [['qwerty', summary(10, 1.5)]]);
    const visit = await freshHook(client().client);
    expect(visit.result.current.summaries.size).toBe(0);
    expect(visit.result.current.pending).toBe(1);
  });
});

describe('scores checked again', () => {
  it('moves the layouts whose numbers changed together, once every layout is checked', async () => {
    await remembered(CONTEXT, [
      ['qwerty', summary(10, 1.5)],
      ['colemak', summary(20, 1)],
    ]);
    const c = client();
    const visit = await freshHook(c.client, [QWERTY, COLEMAK]);
    const shown = visit.result.current.summaries;

    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(report(30, 2));
    await waitFor(() => expect(c.asked()).toBe(2));
    // Changed, but held while the rest are still being checked.
    expect(visit.result.current.summaries).toBe(shown);
    expect(visit.result.current.summaries.get('qwerty')?.effort).toBe(10);

    c.answer(report(20, 1));
    await waitFor(() => expect(visit.result.current.summaries.get('qwerty')?.effort).toBe(30));
    expect(visit.result.current.summaries.get('colemak')?.effort).toBe(20);
  });

  it('shows a score for a layout that had none as soon as it lands', async () => {
    await remembered(CONTEXT, [['qwerty', summary(10, 1.5)]]);
    const c = client();
    // Colemak is checked first, and has nothing to show until it is.
    const visit = await freshHook(c.client, [COLEMAK, QWERTY]);
    expect(visit.result.current.pending).toBe(1);

    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(report(25, 1));
    await waitFor(() => expect(visit.result.current.summaries.get('colemak')?.effort).toBe(25));
    // Qwerty is still being checked meanwhile.
    expect(c.asked()).toBe(2);
    expect(visit.result.current.pending).toBe(0);
  });

  it('remembers each score as it lands, so leaving halfway loses nothing', async () => {
    const c = client();
    const visit = await freshHook(c.client, [QWERTY, COLEMAK]);
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(report(30, 2));
    await waitFor(() => expect(c.asked()).toBe(2));
    visit.unmount();

    const again = await freshHook(client().client, [QWERTY, COLEMAK]);
    expect(again.result.current.summaries.get('qwerty')?.effort).toBe(30);
    expect(again.result.current.pending).toBe(1);
  });
});

/** A report with a heat map to draw, and a rule the heat map has no use for. */
function reportWithHeat(effort: number, sfb: number): ReportDTO {
  return {
    ...report(effort, sfb),
    results: [
      { id: 'effort', value: effort, per_layer_key: { 0: { 0: 3 } } },
      { id: 'sfb', value: sfb, per_layer_key: {} },
      { id: 'alternation', value: 1, per_layer_key: { 0: { 1: 9 } } },
    ],
    usageByLayer: [[4, 2, 0]],
    usageAll: [4, 2, 0],
    layerTapsByLayer: [[0, 0, 0]],
  } as unknown as ReportDTO;
}

describe('heat of each layout', () => {
  it('keeps what a heat map is drawn from as each layout lands, and nothing else of the report', async () => {
    const c = client();
    const visit = await freshHook(c.client);
    expect(visit.result.current.heats.size).toBe(0);
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(visit.result.current.heats.has('qwerty')).toBe(true));
    expect(visit.result.current.heats.get('qwerty')).toEqual({
      usageByLayer: [[4, 2, 0]],
      usageAll: [4, 2, 0],
      layerTapsByLayer: [[0, 0, 0]],
      results: [
        { id: 'effort', per_layer_key: { 0: { 0: 3 } } },
        { id: 'sfb', per_layer_key: {} },
      ],
    });
  });

  it('has none for a score a visit remembers: it is what this visit analyzed', async () => {
    await remembered(CONTEXT, [['qwerty', summary(10, 1.5)]]);
    const c = client();
    const visit = await freshHook(c.client);
    // The visit has begun to analyze it again, and has shown the score meanwhile, without a heat.
    await waitFor(() => expect(c.asked()).toBe(1));
    expect(visit.result.current.summaries.get('qwerty')?.effort).toBe(10);
    expect(visit.result.current.heats.size).toBe(0);
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(visit.result.current.heats.has('qwerty')).toBe(true));
  });

  it('lands it for every layout of one analysis, though the analysis is made once', async () => {
    const c = client();
    const visit = await freshHook(c.client, [QWERTY, { key: 'copy', layout: QWERTY.layout }]);
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(visit.result.current.heats.has('copy')).toBe(true));
    expect(visit.result.current.heats.get('copy')).toBe(visit.result.current.heats.get('qwerty'));
    expect(c.asked()).toBe(1);
  });

  it('changes nothing, and draws nothing again, for a list that is already scored', async () => {
    const c = client();
    const visit = await freshHook(c.client);
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(visit.result.current.heats.has('qwerty')).toBe(true));
    const shown = visit.result.current;
    // The same list asked for again, wanting its heat now: nothing is analyzed, nothing replaced.
    visit.rerender();
    await vi.advanceTimersByTimeAsync(2000);
    expect(c.asked()).toBe(1);
    expect(visit.result.current.heats).toBe(shown.heats);
  });

  it('is worked out again with the score once the text is another by the same name', async () => {
    vi.resetModules();
    const { useSummaries } = await import('./use-summaries.js');
    const { AnalysisClientProvider } = await import('./client-context.js');
    const c = client();
    let contents = 'one';
    c.client.corpusKey = async (id) => (id === 'custom:mine' ? `${id}@${contents}` : id);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AnalysisClientProvider client={c.client}>{children}</AnalysisClientProvider>
    );
    // Mixed in, a text saved over makes another mix.
    const settings = { ...OPTS, corpus2: 'custom:mine', share: 30 };
    const visit = () => renderHook(() => useSummaries(ENTRIES, settings, CONTEXT), { wrapper });

    const first = visit();
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(first.result.current.heats.has('qwerty')).toBe(true));
    const heat = first.result.current.heats.get('qwerty');
    first.unmount();

    // On the same contents nothing is asked again.
    const same = visit();
    await vi.advanceTimersByTimeAsync(2000);
    expect(c.asked()).toBe(1);
    same.unmount();

    contents = 'two';
    const after = visit();
    await waitFor(() => expect(c.asked()).toBe(2));
    c.answer(reportWithHeat(20, 2.5));
    await waitFor(() => expect(after.result.current.summaries.get('qwerty')?.effort).toBe(20));
    expect(after.result.current.heats.get('qwerty')).not.toBe(heat);
  });

  it('is null for a layout that could not be analyzed, so its card does not wait for one', async () => {
    const failing = {
      corpusKey: async (id: string) => id,
      peek: async () => null,
      analyze: async () => {
        throw new Error('no such text');
      },
    } as unknown as AnalysisClient;
    const visit = await freshHook(failing);
    await waitFor(() => expect(visit.result.current.heats.has('qwerty')).toBe(true));
    expect(visit.result.current.heats.get('qwerty')).toBeNull();
  });

  it('is of the analysis a layout was scored on: never drawn from another text or sample', async () => {
    vi.resetModules();
    const { useSummaries } = await import('./use-summaries.js');
    const { AnalysisClientProvider } = await import('./client-context.js');
    const c = client();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AnalysisClientProvider client={c.client}>{children}</AnalysisClientProvider>
    );
    const visit = renderHook(({ settings }) => useSummaries(ENTRIES, settings, CONTEXT), {
      wrapper,
      initialProps: { settings: OPTS },
    });
    await waitFor(() => expect(c.asked()).toBe(1));
    c.answer(reportWithHeat(10, 1.5));
    await waitFor(() => expect(visit.result.current.heats.has('qwerty')).toBe(true));

    // The same layout on a longer sample has no heat yet, though its score is still shown.
    visit.rerender({ settings: { ...OPTS, sample: 20_000 } });
    expect(visit.result.current.heats.size).toBe(0);
    expect(visit.result.current.summaries.get('qwerty')?.effort).toBe(10);

    // Back on the first, it is there at once, without asking again.
    visit.rerender({ settings: OPTS });
    expect(visit.result.current.heats.has('qwerty')).toBe(true);
    expect(c.asked()).toBe(1);
  });
});

describe('the order of the list', () => {
  const layout = (key: string, name: string, homeRow?: string): Sortable => ({
    key,
    name,
    homeRow,
  });
  const DVORAK = layout('b:dvorak', 'Dvorak', 'aoeuidhtns');
  const QWERTY_ROW = layout('b:qwerty', 'Qwerty', 'asdfghjkl');
  const BIRD = layout('b:bird', 'Bird', 'rsntpkheia');
  const BIRD_30 = layout('b:bird-30', 'Bird 30', 'rsntpkheia');
  const EMPTY = layout('c:empty', 'An empty board', '');
  const READING = layout('c:reading', 'Being read');
  const ALL = [READING, BIRD_30, QWERTY_ROW, EMPTY, BIRD, DVORAK];
  const order = (key: SortKey, summaries = new Map<string, LayoutSummary>()) =>
    [...ALL].sort(compareBy(key, summaries)).map((l) => l.name);

  it('orders usage and travel by their numbers, with ties by name and missing scores last', () => {
    const scores = new Map<string, LayoutSummary>();
    for (const [layout, value] of [
      [QWERTY_ROW, 0],
      [BIRD_30, 20],
      [BIRD, 20],
      [DVORAK, null],
    ] as const) {
      scores.set(layout.key, {
        ...summary(50, 1),
        metrics: { home_row: [value, 'percent'], finger_travel: [value, 'distance'] },
      });
    }
    scores.set(EMPTY.key, summary(50, 1)); // A ranking saved before additional metrics.
    expect(order('metric:home_row', scores)).toEqual([
      'Bird',
      'Bird 30',
      'Qwerty',
      'An empty board',
      'Being read',
      'Dvorak',
    ]);
    expect(order('metric:finger_travel', scores).slice(0, 3)).toEqual([
      'Qwerty',
      'Bird',
      'Bird 30',
    ]);
    expect(order('home_row', scores)[0]).toBe('Dvorak');
  });

  it('puts layouts in the order of their home-row letters, ties by name, one with none last', () => {
    expect(order('home_row')).toEqual([
      'Dvorak',
      'Qwerty',
      'Bird',
      'Bird 30',
      'An empty board',
      'Being read',
    ]);
  });

  it('puts every layout in one order, by the numbers alone: nothing is held back for what it skips', () => {
    // Dvorak skips the most of the text and has the best numbers: it leads, as any other would.
    const skipping: LayoutSummary = { ...summary(10, 1), skipped: 40, missing: ['ã', 'ç'] };
    const summaries = new Map(ALL.map((l) => [l.key, l === DVORAK ? skipping : summary(20, 2)]));
    expect(order('effort', summaries)[0]).toBe('Dvorak');
    expect(order('sfb', summaries)[0]).toBe('Dvorak');
    // And by its worst numbers it is last, among the rest, not apart from them.
    const worst = new Map(
      ALL.map((l) => [l.key, l === DVORAK ? { ...skipping, effort: 99, sfb: 9 } : summary(20, 2)]),
    );
    expect(order('effort', worst).at(-1)).toBe('Dvorak');
    expect(order('home_row')[0]).toBe('Dvorak');
    expect(order('name')[0]).toBe('An empty board');
  });
});
