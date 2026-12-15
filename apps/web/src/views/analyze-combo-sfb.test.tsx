import type { Binding, Layout } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ReportDTO } from '../engine/protocol.js';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { openSettings, renderRoute, testClient } from '../test/render.js';
import { encodeInline } from '../url/inline.js';
import { inlineRef } from '../url/params.js';

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/**
 * C is a combo of T's key and the space bar's, E is another key of that thumb, and A keeps the text
 * from being those three letters alone. Every other character goes untyped, so the only same-finger
 * pairs are C, E and the space; C/T and C/space repeat a physical member (#319).
 */
const layout: Layout = {
  format: 'layerbench/layout@1',
  name: 'Combo SFB',
  hostLocale: 'symbols',
  geometry: { preset: '3x5+2' },
  keys: { space: 'L0' },
  layers: [{ id: 'base', bindings: { L0: kp(' '), L1: kp('e'), LHI: kp('t'), RHI: kp('a') } }],
  combos: [{ id: 'c', keys: ['LHI', 'L0'], binding: kp('c'), layers: ['base'], role: 'typing' }],
};

const LETTERS = ['ce', 'ec'];
const REPEATS = ['ct', 'tc'];

/** The engine the page asks, keeping every report it answers with. */
function reporting() {
  const client = testClient();
  const reports: ReportDTO[] = [];
  const analyze = client.analyze.bind(client);
  const peek = client.peek.bind(client);
  client.analyze = async (request, opts) => {
    const report = await analyze(request, opts);
    reports.push(report);
    return report;
  };
  // A report already kept is shown without being asked for again.
  client.peek = async (request) => {
    const report = await peek(request);
    if (report) reports.push(report);
    return report;
  };
  return { client, reports };
}

function sfbOf(report: ReportDTO) {
  const sfb = report.results.find((r) => r.id === 'sfb');
  if (!sfb) throw new Error('no SFB result');
  return sfb;
}

const card = () => document.getElementById('metric-sfb') as HTMLElement;

/** The pairs the SFB card lists, in alphabetical order. */
const listed = () =>
  [...card().querySelectorAll('.lb-items li button')].map((b) => b.textContent ?? '').sort();

/** The share the card's finger bars give a finger, as its tooltip says it. */
const barOf = (finger: string) =>
  within(card())
    .getByTitle(new RegExp(`^${finger}: `))
    .title.split(': ')[1];

describe('Same-finger bigrams through a typing combo', () => {
  it('lists them with Space on and off, and credits the finger both presses used', async () => {
    const user = userEvent.setup();
    const { client, reports } = reporting();
    const ref = inlineRef(await encodeInline(layout));
    renderRoute(`/analyze?layout=${encodeURIComponent(ref)}&corpus=pt-br-general`, {
      client,
      storage: new IndexedDbAdapter('layerbench-combo-sfb'),
    });

    /** What the card shows is what the engine said, and each pair's share is its one finger's. */
    const shows = async (pairs: string[]) => {
      await waitFor(() => expect(listed()).toEqual([...pairs].sort()), { timeout: 25_000 });
      const sfb = sfbOf(reports.at(-1) as ReportDTO);
      expect(sfb.items.map((i) => i.label).sort()).toEqual(listed());
      const value = `${(sfb.value as number).toFixed(2)}%`;
      expect(card()).toHaveTextContent(value);
      const summary = screen.getByRole('list', { name: 'Summary metrics' });
      expect(within(summary).getByText('SFB').closest('li')).toHaveTextContent(value);
      const count = (labels: string[]) =>
        sfb.items.reduce((n, i) => n + (labels.includes(i.label) ? (i.count ?? 0) : 0), 0);
      const all = count(pairs);
      expect(all).toBeGreaterThan(0);
      expect(barOf('LT')).toBe('100.00%');
      expect(within(card()).queryByTitle(/^LI: /)).toBeNull();
      const repeats = (reports.at(-1) as ReportDTO).results.find((r) => r.id === 'repeats');
      for (const pair of REPEATS) expect(repeats?.items.some((i) => i.label === pair)).toBe(true);
      return sfb.value as number;
    };

    // T's own numbers, open the whole way through, list the pairs of the combo it is part of.
    const off = await shows(LETTERS);
    await user.click(screen.getByRole('button', { name: /^Key LHI:/ }));
    const numbers = await screen.findByRole('region', { name: 'Key numbers' });
    // The row opens once the worker has sent the key's lists.
    const row = await waitFor(() => {
      const button = within(numbers).getByText('SFB').closest('button');
      if (!button) throw new Error('no SFB list yet');
      return button;
    });
    await user.click(row);
    const throughT = async (pairs: string[]) =>
      waitFor(
        () => {
          const list = within(numbers).getByRole('list', { name: / through LHI / });
          const labels = within(list).getAllByRole('button');
          expect(labels.map((b) => b.textContent).sort()).toEqual([...pairs].sort());
        },
        { timeout: 25_000 },
      );
    await throughT(LETTERS);

    const settings = await openSettings();
    const space = within(settings).getByRole('checkbox', { name: 'Space' });
    await user.click(space);
    const on = await shows([...LETTERS, 'e␣', '␣e']);
    expect(on).toBeGreaterThan(off);
    // The space beside the combo repeats a member, rather than adding SFBs through T.
    await throughT(LETTERS);

    // Nothing of the analysis with space stays behind.
    await user.click(space);
    expect(await shows(LETTERS)).toBe(off);
    await throughT(LETTERS);
  }, 120_000);
});
