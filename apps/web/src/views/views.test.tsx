import { bundledLayout, LANGUAGE_PROFILES, type Layout, toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setCommunitySource } from '../community/community.js';
import { heatMap, heatPeak } from '../engine/heat.js';
import type { AnalysisClient, AnalyzeRequest, ReportDTO } from '../engine/protocol.js';
import { CompositeStorage } from '../storage/composite.js';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { branchWith, communityDoc } from '../test/community.js';
import { layerCounter, layerNames, openLegend, showLayer, shownLayer } from '../test/layers.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import {
  LIBRARY,
  openSettings,
  rankingSays,
  renderRoute,
  testClient,
  toastShown,
} from '../test/render.js';
import { encodeInline } from '../url/inline.js';
import { type HeatMode, inlineRef } from '../url/params.js';

const QWERTY_TEXT = 'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /';
/** A text long enough to build a corpus from. */
const FOX = Array.from(
  { length: 30 },
  (_, i) => `The quick brown fox ${['jumps', 'leaps', 'runs'][i % 3]} over the lazy dog.`,
).join(' ');

let counter = 0;

/** Each test gets its own database, so custom documents never leak between cases. */
function freshStorage(): IndexedDbAdapter {
  return new IndexedDbAdapter(`layerbench-view-${++counter}`);
}

describe('Library', () => {
  it('lists the bundled layouts', async () => {
    renderRoute(LIBRARY, { storage: freshStorage() });
    expect(await screen.findByRole('heading', { name: 'Layouts' })).toBeInTheDocument();
    expect(screen.getByText('Graphite')).toBeInTheDocument();
    expect(screen.getByText('Magic Romak')).toBeInTheDocument();
    expect(screen.getByText(/Nothing custom yet/)).toBeInTheDocument();
  });

  it('imports in a dialog of its own, not under the list', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });
    await screen.findByRole('heading', { name: 'Layouts' });
    const dialog = screen
      .getByRole('heading', { hidden: true, name: 'Import a layout' })
      .closest('dialog') as HTMLDialogElement;
    expect(dialog).not.toHaveAttribute('open');

    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('tab', { name: 'Text or JSON', selected: true })).toBeVisible();
    await user.click(within(dialog).getByRole('tab', { name: 'keymap-drawer' }));
    expect(await within(dialog).findByLabelText('keymap-drawer YAML')).toBeVisible();
    expect(within(dialog).queryByLabelText('Layout to import')).not.toBeVisible();
    // The arrow keys move between the tabs too.
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByRole('tab', { name: 'Text or JSON', selected: true })).toHaveFocus();
    expect(within(dialog).getByLabelText('Layout to import')).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(dialog).not.toHaveAttribute('open');
  });

  it('previews a text layout as it is typed', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });
    await screen.findByRole('heading', { name: 'Layouts' });
    await user.click(screen.getByRole('button', { name: 'Import' }));

    // Pasted rather than typed key by key: what is under test is that the preview follows the text,
    // and forty keystrokes each re-rendering every bundled layout only measures the machine.
    await user.click(screen.getByLabelText('Layout to import'));
    await user.paste(QWERTY_TEXT);

    // The preview keyboard appears once the text parses.
    await waitFor(
      () => {
        expect(document.getElementById('kb-import')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('button', { name: 'Open in analyzer' })).toBeEnabled();
  });

  it('shows a custom layout saved earlier and offers to analyze it', async () => {
    const storage = freshStorage();
    const layout = bundledLayout('colemak-dh')!;
    await storage.put('layouts', 'my-romak', toCanonicalJson({ ...layout, name: 'My Romak' }));

    renderRoute(LIBRARY, { storage });

    expect(await screen.findByText('My Romak')).toBeInTheDocument();
    const card = screen.getByText('My Romak').closest('article') as HTMLElement;
    expect(within(card).getByRole('link', { name: 'Analyze My Romak' })).toHaveAttribute(
      'href',
      expect.stringContaining('custom%3Amy-romak'),
    );
  });
});

describe('Compare', () => {
  it('analyzes both layouts and ranks each metric', async () => {
    renderRoute('/compare?layout=magic-romak&b=graphite&corpus=pt-br-general&sample=20000', {
      storage: freshStorage(),
    });

    expect(await screen.findByLabelText('Layout A')).toBeInTheDocument();
    expect(screen.getByLabelText('Layout B')).toBeInTheDocument();

    // The delta table only appears once both sides have finished.
    const table = await screen.findByRole('table', undefined, { timeout: 25_000 });
    expect(within(table).getByText('Δ (B − A)')).toBeInTheDocument();
    expect(within(table).getByText('Same finger bigrams')).toBeInTheDocument();
    // Effort is banded like the Doc's metrics: each side's number carries its badge.
    const effort = within(table).getByText('Effort', { selector: 'div' }).closest('tr');
    expect(effort?.querySelectorAll('.lb-band')).toHaveLength(2);
    // Effort's and SFB's badges lead to the Layouts Doc's ruler in the guide: in the table on both
    // sides, and in each side's summary.
    const links = screen.getAllByRole('link', { name: /how it is rated/ });
    expect(links).toHaveLength(8);
    for (const link of links) {
      expect(link.getAttribute('href')).toMatch(/\/guide\/analyzing#the-layouts-doc-rule-set$/);
    }
  });

  it('leads its badges to the ruler of the rules in the link', async () => {
    renderRoute(
      '/compare?layout=magic-romak&b=graphite&corpus=pt-br-general&sample=20000&rules=cyanophage',
      { storage: freshStorage() },
    );
    await screen.findByRole('table', undefined, { timeout: 25_000 });
    const links = screen.getAllByRole('link', { name: /how it is rated/ });
    expect(links).toHaveLength(8);
    for (const link of links) {
      expect(link.getAttribute('href')).toMatch(/\/guide\/analyzing#the-cyanophage-like-rule-set$/);
    }
  }, 60_000);

  it("draws each side's keys as Analyze does: as written, holds along the bottom, numbered and listed", async () => {
    renderRoute(
      '/compare?layout=magic-sturdy&b=magic-romak&off=repeat&corpus=en-general&sample=20000',
      {
        storage: freshStorage(),
      },
    );
    const board = (side: string) =>
      waitFor(() => {
        const el = document.getElementById(`kb-${side}`);
        expect(el).toBeTruthy();
        return el as HTMLElement;
      });
    const boardA = await board('A');
    // Typed without repeat, its Repeat key is still drawn as it is written.
    await waitFor(() => expect(boardA.textContent).toContain('⟳'));
    const holds = [...boardA.querySelectorAll('.lb-key-hold')].map((t) => t.textContent);
    expect(holds).toEqual(expect.arrayContaining(['Numb', 'Symb']));
    // Magic Romak's adaptive keys do not fit their caps: numbered, and listed under its board.
    const boardB = await board('B');
    expect(boardB.querySelectorAll('.lb-key-number').length).toBeGreaterThan(0);
    const side = boardB.closest('section') as HTMLElement;
    // The Legend is a popup, not a list under the board: opened, it lists them.
    expect(within(side).queryByRole('list', { name: 'Key legend' })).toBeNull();
    const list = await openLegend(userEvent.setup(), 'B');
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0);
    // The navigator stays right under the board, as on Analyze.
    const nav = within(side).getByRole('group', { name: 'Layers of B' });
    const follows = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(boardB, nav)).toBe(true);
  });

  it('shows Settings as Analyze does: the Library’s gear on a phone, words wider', async () => {
    const analyze = renderRoute('/analyze?layout=qwerty', { storage: freshStorage() });
    const analyzes = (await screen.findByRole('button', { name: 'Settings' })).outerHTML;
    analyze.unmount();

    renderRoute('/compare?layout=qwerty&b=graphite&sample=20000', { storage: freshStorage() });
    const button = await screen.findByRole('button', { name: 'Settings' });
    expect(button.outerHTML).toBe(analyzes);
    expect(button.querySelector('svg')).toHaveClass('sm:hidden');
    // On a phone it shares a row with the Analyze links.
    const row = button.closest('.lb-wide') as HTMLElement;
    expect(within(row).getByRole('link', { name: 'Analyze A' })).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Analyze B' })).toBeInTheDocument();
  });

  it('compares a community layout its link names', async () => {
    setCommunitySource(branchWith(communityDoc('night-owl', 'Night owl')));
    renderRoute('/compare?layout=community:night-owl&b=graphite&corpus=en-general&sample=20000', {
      storage: freshStorage(),
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Layout A')).toHaveValue('community:night-owl'),
    );
    expect(
      within(screen.getByLabelText('Layout A')).getByRole('option', { name: 'Night owl' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('table', undefined, { timeout: 25_000 })).toBeInTheDocument();
  });

  it('shows every layer of each layout, one at a time', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=magic-romak&b=rsthd&corpus=pt-br-general&sample=20000', {
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    expect(await layerNames(user, 'Layers of A')).toEqual([
      'Alpha 1',
      'Alpha 2',
      'Ç extension',
      'Numbers',
      'Symbols',
    ]);
    // RSTHD's base layer, then its Numbers and Symbols, once it is read.
    await waitFor(() => expect(layerCounter('Layers of B')).toBe('1 / 3'));
    expect(await layerNames(user, 'Layers of B')).toEqual(['Base', 'Numbers', 'Symbols']);

    // Each side turns on its own, and the other keeps the layer it was on.
    const boardA = () => document.getElementById('kb-A')?.textContent ?? '';
    await showLayer(user, 'Alpha 1', 'Layers of A');
    expect(boardA()).not.toContain('qu');
    await showLayer(user, 'Alpha 2', 'Layers of A');
    expect(shownLayer('Layers of A')).toBe('Alpha 2');
    expect(shownLayer('Layers of B')).toBe('Symbols');
    expect(boardA()).toContain('qu');
  });

  it('reaches the combos a board does not draw, on the side that has them', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=t-34&b=graphite&sample=20000', { storage: freshStorage() });
    await screen.findByRole('group', { name: 'Layers of A' });
    const [a, b] = ['A', 'B'].map(
      (side) => screen.getByRole('group', { name: `Layers of ${side}` }).closest('section')!,
    );
    const button = await within(a).findByRole('button', { name: '40 more combos on Base' });
    expect(within(b).queryByRole('button', { name: /more combos? on/ })).toBeNull();
    await user.click(button);
    const dialog = screen.getByRole('dialog', { name: 'Combos on Base' });
    expect(within(dialog).getAllByRole('figure')).toHaveLength(40);
  });

  it('offers the custom layouts on both sides, as Analyze does', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    const mine = { ...toCanonicalJson(bundledLayout('qwerty')!), id: 'mine', name: 'Mine' };
    await storage.put('layouts', 'mine', mine, { message: 'seed' });
    const { currentSearch } = renderRoute('/compare?layout=qwerty&b=graphite&sample=20000', {
      storage,
    });

    const a = await screen.findByLabelText('Layout A');
    await waitFor(() =>
      expect(within(a).getByRole('option', { name: 'Mine' })).toBeInTheDocument(),
    );
    const b = screen.getByLabelText('Layout B');
    expect(within(b).getByRole('option', { name: 'Mine' })).toHaveValue('custom:mine');

    // Each group is in alphabetical order.
    const names = (group: string) =>
      [...(a.querySelector(`optgroup[label="${group}"]`)?.children ?? [])].map(
        (o) => o.textContent,
      );
    const bundled = names('Bundled');
    expect(bundled).toEqual(
      [...bundled].sort((x, y) => x!.localeCompare(y!, 'en', { sensitivity: 'base' })),
    );

    await user.selectOptions(b, 'custom:mine');
    await waitFor(() => expect(currentSearch()).toContain('b=custom%3Amine'));
  });

  /** The engine, keeping every analysis it is asked for. */
  function recording(): { client: AnalysisClient; requests: AnalyzeRequest[] } {
    const real = testClient();
    const requests: AnalyzeRequest[] = [];
    const client = new Proxy(real, {
      get(target, prop) {
        if (prop === 'analyze') {
          return (...args: Parameters<AnalysisClient['analyze']>) => {
            requests.push(args[0]);
            return target.analyze(...args);
          };
        }
        const member = Reflect.get(target, prop);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    });
    return { client, requests };
  }

  it('compares both layouts typed without the features left unticked', async () => {
    const user = userEvent.setup();
    const { client, requests } = recording();
    const { currentSearch } = renderRoute(
      '/compare?layout=magic-romak&b=graphite&corpus=pt-br-general&sample=20000&off=macros',
      { client, storage: freshStorage() },
    );

    const settings = await openSettings();
    const macros = within(settings).getByRole('checkbox', { name: 'Multi-letter macros' });
    expect(macros).not.toBeChecked();
    for (const name of ['Adaptive keys', 'Repeat key', 'Typing combos']) {
      expect(within(settings).getByRole('checkbox', { name })).toBeChecked();
    }
    expect(screen.getByRole('status')).toHaveTextContent(
      'Both layouts typed without multi-letter macros.',
    );
    const romak = () => requests.filter((r) => r.layout.name === 'Magic Romak');
    await waitFor(() => expect(romak()).not.toHaveLength(0));
    // Both go as written, and the engine types them without their multi-letter macros.
    expect(romak()[0].settings.without).toEqual(['macros']);
    expect(requests.every((r) => r.settings.without.join() === 'macros')).toBe(true);
    const analyzeA = screen.getByRole('link', { name: 'Analyze A' }) as HTMLAnchorElement;
    expect(analyzeA.href).toContain('off=macros');
    // Either layout opens in Analyze, typed as it was compared.
    const analyzeB = screen.getByRole('link', { name: 'Analyze B' }) as HTMLAnchorElement;
    expect(analyzeB.href).toContain('layout=graphite');
    expect(analyzeB.href).toContain('off=macros');
    expect(analyzeB.href).not.toContain('b=');

    await user.click(macros);
    await waitFor(() => expect(currentSearch()).not.toContain('off='));
    expect(currentSearch()).toContain('b=graphite');
    expect(screen.queryByRole('status')).toBeNull();
    await waitFor(() => expect(romak().some((r) => r.settings.without.length === 0)).toBe(true));

    await user.click(screen.getByRole('checkbox', { name: 'Adaptive keys' }));
    await waitFor(() => expect(currentSearch()).toContain('off=adaptive'));
    expect(currentSearch()).toContain('b=graphite');
  }, 60_000);
});

describe('Compare, heat', () => {
  /** The heat of each heated key on a side's board, in percent, as drawn, lowest first. */
  const heatPercents = (side: string) =>
    [...(document.getElementById(`kb-${side}`)?.querySelectorAll('.lb-key-cap') ?? [])]
      .map((cap) =>
        Number(/var\(--lb-heat\) (\d+)%/.exec(cap.getAttribute('style') ?? '')?.[1] ?? 0),
      )
      .filter((pct) => pct > 0)
      .sort((a, b) => a - b);

  /** What `heatMap` gives for a layer of the report against `top`, as a board draws it. */
  const percentsOf = (report: ReportDTO, mode: HeatMode, top?: number, layer = 0) =>
    Object.values(heatMap(report, mode, layer, top))
      .map((v) => Math.round(v * 100))
      .filter((pct) => pct > 0)
      .sort((a, b) => a - b);

  const sideOf = (side: string) =>
    screen.getByRole('group', { name: `Layers of ${side}` }).closest('section') as HTMLElement;

  /**
   * The engine, keeping every analysis it is asked for. It never answers for a layout `held` names,
   * and fails for one `failing` names.
   */
  function engine({ held = [], failing = [] }: { held?: string[]; failing?: string[] } = {}) {
    const real = testClient();
    const requests: AnalyzeRequest[] = [];
    const nameOf = (request: AnalyzeRequest) => String(request.layout.name);
    const answered = (request: AnalyzeRequest) =>
      !held.includes(nameOf(request)) && !failing.includes(nameOf(request));
    const client = new Proxy(real, {
      get(target, prop) {
        if (prop === 'peek') {
          return (request: AnalyzeRequest) =>
            answered(request) ? target.peek(request) : Promise.resolve(null);
        }
        if (prop === 'analyze') {
          return (...args: Parameters<AnalysisClient['analyze']>) => {
            const [request, opts] = args;
            requests.push(request);
            if (failing.includes(nameOf(request))) {
              return Promise.reject(new Error(`${nameOf(request)} could not be typed`));
            }
            if (held.includes(nameOf(request))) {
              return new Promise<never>((_, reject) => {
                opts?.signal?.addEventListener('abort', () =>
                  reject(new DOMException('aborted', 'AbortError')),
                );
              });
            }
            return target.analyze(...args);
          };
        }
        const member = Reflect.get(target, prop);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    });
    /** The report the page was given for the layout named, asked of the engine again. */
    const reportOf = (name: string) => {
      const request = requests.find((r) => nameOf(r) === name);
      if (!request) throw new Error(`${name} was never analyzed`);
      return real.analyze(request);
    };
    return { client, requests, reportOf };
  }

  it('colours both boards on one scale, the busiest key of either, with one legend', async () => {
    const { client, reportOf } = engine();
    renderRoute('/compare?layout=qwerty&b=graphite&corpus=en-general&sample=20000&heat=effort', {
      client,
      storage: freshStorage(),
    });
    expect(await screen.findByRole('combobox', { name: 'Heat' })).toHaveValue('effort');
    const legends = document.querySelectorAll('.lb-heat-legend');
    expect(legends).toHaveLength(1);
    expect(legends[0].textContent).toContain(
      'Effort: the work of pressing it, against the busiest key of all layers of both layouts.',
    );

    await screen.findByRole('table', undefined, { timeout: 25_000 });
    const [a, b] = await Promise.all([reportOf('Qwerty'), reportOf('Graphite')]);
    const top = Math.max(heatPeak(a, 'effort'), heatPeak(b, 'effort'));
    const [expectedA, expectedB] = [percentsOf(a, 'effort', top), percentsOf(b, 'effort', top)];
    // Only one of the two has the busiest key: a scale of each board's own would hide which.
    expect(Math.max(...expectedA, ...expectedB)).toBe(100);
    expect(Math.min(Math.max(...expectedA), Math.max(...expectedB))).toBeLessThan(100);
    await waitFor(() => expect(heatPercents('A')).toEqual(expectedA));
    expect(heatPercents('B')).toEqual(expectedB);

    // A key says its colour in words, so the busiest key is named on one board only.
    const busiest = (side: string) =>
      [...(document.getElementById(`kb-${side}`)?.querySelectorAll('.lb-key') ?? [])].some((key) =>
        key.getAttribute('aria-label')?.endsWith('Effort: 100% of the busiest key'),
      );
    expect([busiest('A'), busiest('B')].filter(Boolean)).toHaveLength(1);
    // Each board writes the share of the typing done on the layer it shows.
    for (const side of ['A', 'B']) {
      expect(within(sideOf(side)).getByTestId('layer-share')).toBeInTheDocument();
    }
  }, 60_000);

  it('colours a layer past the base against the busiest key of both layouts', async () => {
    const user = userEvent.setup();
    const { client, reportOf } = engine();
    renderRoute(
      '/compare?layout=magic-romak&b=qwerty&corpus=pt-br-general&sample=20000&heat=effort',
      { client, storage: freshStorage() },
    );
    await screen.findByRole('table', undefined, { timeout: 25_000 });
    const [a, b] = await Promise.all([reportOf('Magic Romak'), reportOf('Qwerty')]);
    // Qwerty's busiest key is the top: a scale of Magic Romak's own would colour it otherwise.
    expect(heatPeak(b, 'effort')).toBeGreaterThan(heatPeak(a, 'effort'));
    const top = heatPeak(b, 'effort');
    await showLayer(user, 'Alpha 2', 'Layers of A');
    // Alpha 2 is the second layer, where the accents are typed.
    const expected = percentsOf(a, 'effort', top, 1);
    expect(expected.length).toBeGreaterThan(0);
    expect(expected).not.toEqual(percentsOf(a, 'effort', undefined, 1));
    await waitFor(() => expect(heatPercents('A')).toEqual(expected));
  }, 60_000);

  it('chooses what the heat measures without analyzing again, kept in the link', async () => {
    const user = userEvent.setup();
    const { client, requests } = engine();
    const { currentSearch } = renderRoute(
      '/compare?layout=qwerty&b=graphite&corpus=en-general&sample=20000',
      { client, storage: freshStorage() },
    );
    // The same five measures Analyze offers, usage first.
    const choice = await screen.findByRole('combobox', { name: 'Heat' });
    expect(choice).toHaveValue('usage');
    expect([...choice.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'Usage',
      'SFB contribution',
      'Effort',
      'Finger travel',
      'Layer taps',
    ]);
    await screen.findByRole('table', undefined, { timeout: 25_000 });
    await waitFor(() => expect(heatPercents('A').length).toBeGreaterThan(10));
    const asked = requests.length;

    await user.selectOptions(choice, 'SFB contribution');
    await waitFor(() => expect(currentSearch()).toContain('heat=sfb'));
    expect(currentSearch()).toContain('b=graphite');
    expect(document.querySelector('.lb-heat-legend p')?.textContent).toMatch(/^SFB contribution: /);
    // Either layout opens in Analyze in the same heat.
    for (const name of ['Analyze A', 'Analyze B']) {
      expect((screen.getByRole('link', { name }) as HTMLAnchorElement).href).toContain('heat=sfb');
    }

    // Neither layout reaches a layer by a tap: both boards stay plain, and say why.
    await user.selectOptions(choice, 'Layer taps');
    await waitFor(() => expect(heatPercents('A')).toEqual([]));
    expect(heatPercents('B')).toEqual([]);
    for (const side of ['A', 'B']) {
      expect(
        within(sideOf(side)).getByText('Nothing on this layer is coloured by Layer taps.'),
      ).toBeInTheDocument();
    }
    expect(requests).toHaveLength(asked);
  }, 60_000);

  it('leaves both boards plain while either layout is being scored', async () => {
    const user = userEvent.setup();
    const { client } = engine({ held: ['Colemak-DH'] });
    renderRoute('/compare?layout=qwerty&b=graphite&corpus=en-general&sample=20000', {
      client,
      storage: freshStorage(),
    });
    await screen.findByRole('table', undefined, { timeout: 25_000 });
    await waitFor(() => expect(heatPercents('B').length).toBeGreaterThan(10));
    expect(screen.queryByText(/^Heat appears/)).toBeNull();

    // Graphite's heat would sit on Colemak-DH's keys, and A's colours wait for the scale both
    // are read on.
    await user.selectOptions(screen.getByLabelText('Layout B'), 'colemak-dh');
    await waitFor(() => expect(heatPercents('B')).toEqual([]));
    expect(heatPercents('A')).toEqual([]);
    for (const side of ['A', 'B']) {
      expect(
        within(sideOf(side)).getByText('Heat appears once both layouts are scored.'),
      ).toBeInTheDocument();
      expect(within(sideOf(side)).queryByTestId('layer-share')).toBeNull();
    }
  }, 60_000);

  it('says why a board is plain right under it, before the list of its numbered keys', async () => {
    const { client } = engine({ held: ['Magic Romak'] });
    renderRoute('/compare?layout=magic-romak&b=graphite&corpus=en-general&sample=20000', {
      client,
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    const side = sideOf('A');
    const note = await within(side).findByText('Heat appears once both layouts are scored.');
    const nav = within(side).getByRole('group', { name: 'Layers of A' });
    const follows = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // The note is right under the navigator; the Legend is not under the board at all.
    expect(follows(nav, note)).toBe(true);
    expect(within(side).queryByRole('list', { name: 'Key legend' })).toBeNull();
    expect(await openLegend(userEvent.setup(), 'A')).toBeInTheDocument();
  }, 60_000);

  it('colours the layout that was scored where the other could not be', async () => {
    const { client, reportOf } = engine({ failing: ['Graphite'] });
    renderRoute('/compare?layout=qwerty&b=graphite&corpus=en-general&sample=20000', {
      client,
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of B' });
    expect(
      await within(sideOf('B')).findByText('No heat: the layout could not be scored.'),
    ).toBeInTheDocument();
    const expected = percentsOf(await reportOf('Qwerty'), 'usage');
    expect(expected.length).toBeGreaterThan(10);
    await waitFor(() => expect(heatPercents('A')).toEqual(expected), { timeout: 25_000 });
    expect(heatPercents('B')).toEqual([]);
  }, 60_000);

  it('waits for one layout, on a scale of its own, where the other cannot be scored', async () => {
    const { client } = engine({ held: ['Qwerty'], failing: ['Graphite'] });
    renderRoute('/compare?layout=qwerty&b=graphite&corpus=en-general&sample=20000', {
      client,
      storage: freshStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of B' });
    expect(
      await within(sideOf('B')).findByText('No heat: the layout could not be scored.'),
    ).toBeInTheDocument();
    expect(
      within(sideOf('A')).getByText('Heat appears once the layout is scored.'),
    ).toBeInTheDocument();
    const legend = document.querySelector('.lb-heat-legend p')?.textContent ?? '';
    expect(legend).toContain('against the busiest key of all layers.');
    expect(legend).not.toContain('both layouts');
  }, 60_000);
});

describe('Compare, sent', () => {
  it('opens custom layouts on both sides without replacing their compact references', async () => {
    const storage = freshStorage();
    const mine = { ...(bundledLayout('colemak') as Layout), id: 'mine', name: 'Mine' };
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    const { currentSearch } = renderRoute(
      '/compare?layout=custom%3Amine&b=mine&corpus=en-general&sample=20000',
      { client: new RecordingClient(), storage },
    );
    await screen.findByText('A: Mine');
    await screen.findByText('B: Mine');
    expect(new URLSearchParams(currentSearch()).get('layout')).toBe('custom:mine');
    expect(new URLSearchParams(currentSearch()).get('b')).toBe('mine');
    // Here, where it is saved, both are still picked as the custom layout.
    const pickers = screen.getAllByRole('combobox', { name: /Layout/ });
    await waitFor(() =>
      expect(pickers.map((p) => (p as HTMLSelectElement).value)).toEqual([
        'custom:mine',
        'custom:mine',
      ]),
    );
  }, 30_000);

  it('picks edits not saved as their own entry, so the saved layout can be picked against them', async () => {
    const storage = freshStorage();
    const mine = { ...(bundledLayout('colemak') as Layout), id: 'mine', name: 'Mine' };
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    // Mine with an edit, as a draft link carries it: its id inside, its contents not those saved.
    const edited = inlineRef(await encodeInline({ ...mine, description: 'edited' }));
    const search = new URLSearchParams({ layout: edited, b: 'custom:mine' });
    renderRoute(`/compare?${search}&corpus=en-general&sample=20000`, {
      client: new RecordingClient(),
      storage,
    });
    const pickers = await screen.findAllByRole('combobox', { name: /Layout/ }, { timeout: 25_000 });
    await waitFor(() =>
      expect(pickers.map((p) => (p as HTMLSelectElement).value)).toEqual([edited, 'custom:mine']),
    );
  }, 30_000);
});

describe('Corpus', () => {
  it('lists the shipped corpora with their provenance', async () => {
    renderRoute('/corpus', { storage: freshStorage() });

    expect(await screen.findByText('Corpora')).toBeInTheDocument();
    // Every shipped corpus is offered: news from the Leipzig collection, one per language.
    expect(await screen.findAllByText(/Leipzig/)).not.toHaveLength(0);
    expect(screen.getAllByText('English — news 2023 (Leipzig)')).not.toHaveLength(0);
    expect(screen.getAllByText('Español — noticias 2023 (Leipzig)')).not.toHaveLength(0);
    expect(screen.getAllByText('Deutsch — Nachrichten 2023 (Leipzig)')).not.toHaveLength(0);
    // The English texts first, the news and then the Markdown, then the rest by name: the code
    // texts among them. The page opens on English.
    const list = screen.getByRole('heading', { name: 'Corpora' }).parentElement
      ?.nextElementSibling as HTMLElement;
    const names = within(list)
      .getAllByRole('button')
      .map((b) => b.querySelector('span > span')?.textContent ?? '');
    expect(names[0]).toMatch(/^English/);
    expect(names[1]).toMatch(/^Markdown/);
    expect(names[2]).toMatch(/^Code — C family/);
    expect(names[3]).toMatch(/^Code — Python family/);
    expect(names[4]).toMatch(/^Deutsch/);
    expect(names.slice(2)).toEqual(
      [...names.slice(2)].sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })),
    );
    expect(within(list).getAllByRole('button')[0]).toHaveClass('menu-active');
    // Facts are counted over a sample of the selected corpus.
    expect(await screen.findByText('Letters', undefined, { timeout: 25_000 })).toBeInTheDocument();
    expect(screen.getByText('Trigrams')).toBeInTheDocument();
  });

  it('offers every language it has a profile for to a custom text, German too', async () => {
    renderRoute('/corpus', { storage: freshStorage() });
    await screen.findByText('Custom corpus');
    const options = within(screen.getByLabelText('Language'))
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value);
    expect(options).toEqual([...Object.keys(LANGUAGE_PROFILES), 'custom']);
    expect(options).toContain('de');
  });

  it('refuses a custom corpus that is too short', async () => {
    const user = userEvent.setup();
    renderRoute('/corpus', { storage: freshStorage() });
    await screen.findByText('Custom corpus');

    await user.type(screen.getByLabelText('Corpus text'), 'too short');
    await user.click(screen.getByRole('button', { name: 'Build corpus' }));

    await toastShown(/^Custom corpus needs at least 1,000 characters$/);
  });

  /** Build a text called My notes on the Corpus page, and save it. */
  async function saveNotes(user: ReturnType<typeof userEvent.setup>, text = FOX) {
    await screen.findByText('Custom corpus');
    await user.clear(screen.getByLabelText('Corpus name'));
    await user.type(screen.getByLabelText('Corpus name'), 'My notes');
    await user.click(screen.getByLabelText('Corpus text'));
    await user.paste(text);
    await user.click(screen.getByRole('button', { name: 'Build corpus' }));
    await user.click(await screen.findByRole('button', { name: 'Save to library' }));
    await toastShown(/^Saved corpus my-notes$/);
  }

  it('saves a text, lists it with the custom texts, and opens it again', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    const { currentSearch } = renderRoute('/corpus', { storage });
    await saveNotes(user);
    expect(await storage.get('corpora', 'my-notes')).not.toBeNull();

    const heading = await screen.findByRole('heading', { name: 'Custom' });
    const custom = heading.nextElementSibling as HTMLElement;
    await user.click(within(custom).getByRole('button', { name: /My notes/ }));
    await waitFor(() => expect(currentSearch()).toContain('id=custom%3Amy-notes'));
    const card = (await screen.findByRole('heading', { name: 'My notes' })).closest(
      'section',
    ) as HTMLElement;
    // Read back from storage, it has its size, its letters, and a way to analyze on it.
    expect(await within(card).findByText(/words · [\d,]+ symbols/)).toBeInTheDocument();
    expect(
      await within(card).findByText('Letters', undefined, { timeout: 25_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Analyze with this corpus' })).toHaveAttribute(
      'href',
      expect.stringContaining('corpus=custom%3Amy-notes'),
    );
  });

  it('opens the text just saved, which the Library then ranks on, and again once saved over', async () => {
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute('/corpus', { storage: freshStorage() });
    const go = async (view: string) => {
      const nav = screen.getByRole('navigation', { name: 'Main' });
      await user.click(within(nav).getByRole('link', { name: view }));
      await waitFor(() => expect(currentPath()).toBe(`/${view.toLowerCase()}`));
    };
    /** The size its card gives the text on show, once it is read. */
    const size = async () => {
      const heading = await screen.findByRole('heading', { name: 'My notes' });
      const card = heading.closest('section') as HTMLElement;
      return (await within(card).findByText(/words · [\d,]+ symbols/)).textContent;
    };
    /** The Qwerty card, located once for this visit to the Library, and its Effort read from it. */
    const qwertyCard = async () =>
      (await screen.findByRole('heading', { name: 'Qwerty' })).closest('article') as HTMLElement;
    const qwertyEffort = (card: HTMLElement) =>
      within(card).getByText('Effort', { selector: 'dt' }).nextElementSibling?.textContent;

    await saveNotes(user);
    await waitFor(() => expect(currentSearch()).toContain('id=custom%3Amy-notes'));
    const first = await size();
    await go('Library');
    expect(currentSearch()).toContain('corpus=custom%3Amy-notes');
    await rankingSays(/symbols of My notes/, 50_000);
    const qwerty = await qwertyCard();
    const before = qwertyEffort(qwerty);

    // Saved over with another text, the same link shows the new one's figures, and the Library,
    // which has ranked on it by that name, ranks again.
    await go('Corpus');
    await saveNotes(user, 'a zebra puzzles over pizza, quizzes and jazz. '.repeat(60));
    await waitFor(async () => expect(await size()).not.toBe(first));
    await go('Library');
    let card = await qwertyCard();
    await waitFor(
      async () => {
        // The Library redraws every card as each score comes in, and a redraw can replace the one
        // found above; the page is searched again only then, never once per poll, which would
        // cost more than the scoring itself.
        if (!card.isConnected) card = await qwertyCard();
        expect(qwertyEffort(card)).not.toBe(before);
      },
      { timeout: 50_000 },
    );
  }, 150_000);

  it('leaves nothing marked as not sent once a text saved signed in is in the account', async () => {
    const user = userEvent.setup();
    const account = new MemoryStorage('github');
    const marks = memoryMarks();
    renderRoute('/corpus', { storage: new CompositeStorage(freshStorage(), account, marks) });
    await saveNotes(user);
    expect((await account.get('corpora', 'my-notes'))?.doc.name).toBe('My notes');
    expect(marks.marked('corpora')).toEqual([]);
  });

  it('says so when a link names a custom text this browser does not have', async () => {
    renderRoute('/corpus?id=custom%3Anowhere', { storage: freshStorage() });
    expect(await screen.findByRole('alert')).toHaveTextContent('text nowhere is not saved here');
  });
});

describe('Custom texts in the pickers', () => {
  /** A text saved as the Corpus view saves one. */
  async function savedText(): Promise<IndexedDbAdapter> {
    const storage = freshStorage();
    const engine = testClient();
    const built = await engine.buildCustomCorpus(FOX, 'My notes', 'en');
    await storage.put('corpora', 'my-notes', await engine.corpusDocument(built.id));
    return storage;
  }

  it('offers them in Analyze, on their own, and analyzes on the one picked', async () => {
    const user = userEvent.setup();
    const recorded: AnalyzeRequest[] = [];
    const engine = testClient();
    const client: AnalysisClient = new Proxy(engine, {
      get(target, prop) {
        const member = Reflect.get(target, prop);
        if (prop !== 'analyze' || typeof member !== 'function') return member;
        return (request: AnalyzeRequest, opts: unknown) => {
          recorded.push(request);
          return member.call(target, request, opts);
        };
      },
    });
    const { currentSearch } = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=20000', {
      client,
      storage: await savedText(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    const corpus = within(await openSettings()).getByRole('combobox', { name: 'Corpus' });
    const option = await within(corpus).findByRole('option', { name: 'My notes' });
    expect(option.closest('optgroup')).toHaveAttribute('label', 'Custom');
    // No groups by language: one list, the English texts first, then the rest by name, then Custom.
    expect([...corpus.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Custom']);
    const shipped = [...corpus.children]
      .filter((o) => o.tagName === 'OPTION')
      .map((o) => o.textContent ?? '');
    expect(shipped[0]).toMatch(/^English/);
    expect(shipped[1]).toMatch(/^Markdown/);
    expect(shipped.slice(2)).toEqual(
      [...shipped.slice(2)].sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })),
    );

    await user.selectOptions(corpus, 'custom:my-notes');
    await waitFor(() => expect(currentSearch()).toContain('corpus=custom%3Amy-notes'));
    // The engine is handed the text itself, under a name of its own.
    await waitFor(() =>
      expect(recorded.some((r) => r.settings.corpus.startsWith('custom:my-notes@'))).toBe(true),
    );
    expect(await screen.findByText('Same finger bigrams')).toBeInTheDocument();
  }, 60_000);

  it('ranks the Library on one', async () => {
    const user = userEvent.setup();
    renderRoute(`${LIBRARY}&corpus=custom%3Amy-notes`, { storage: await savedText() });
    // Once every layout is scored on it.
    expect(await rankingSays(/symbols of My notes/, 50_000)).toBeInTheDocument();
    expect(
      screen.getAllByText('Effort', { selector: 'dt' })[0].nextElementSibling?.textContent,
    ).toMatch(/\d/);

    await user.click(screen.getByRole('button', { name: 'Rank and filter' }));
    const corpus = await screen.findByRole('combobox', { name: 'Corpus' });
    expect(corpus).toHaveDisplayValue('My notes');
  }, 90_000);
});
