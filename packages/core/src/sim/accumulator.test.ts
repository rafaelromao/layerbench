import { describe, expect, it } from 'vitest';
import { eighteenKeys } from '../fixtures/boards.js';
import { compileLayout } from '../layout/compile.js';
import { Accumulator, type AccumulatorOptions } from './accumulator.js';
import { Machine } from './machine.js';
import { explain } from './resolver.js';

/**
 * Eighteen keys: `l` on LTR, `s` on LHR, `r` on LHM, `t` on LHI, `a` on RHR, space on L0, which
 * holds Numbers, where `1` is on LHI.
 */
const compiled = compileLayout(eighteenKeys());
const OPTS = { caseMode: 'fold' as const, crossWord: 'reset' as const };

describe('what the resolver hands the accumulator, in order', () => {
  it('lets the keys still held come up after the last word', () => {
    const steps = explain(compiled, 'al1', OPTS).steps.map((s) => `${s.key}:${s.kind}`);
    expect(steps).toEqual(['RHR:tap', 'LTR:tap', 'L0:hold_press', 'LHI:tap', 'L0:hold_release']);
  });
});

/** An accumulator on Eighteen keys, and a machine to press its keys with. */
function gather(options: AccumulatorOptions = { crossWord: 'reset' }) {
  const machine = new Machine(compiled, true);
  const accumulator = new Accumulator(compiled, options, ['excluded']);
  const pos = (id: string) => compiled.keyIndex.get(id)!;
  const tap = (id: string) => machine.perform({ type: 'tap', pos: pos(id) });
  const hold = (id: string) => machine.perform({ type: 'hold_press', pos: pos(id) });
  const release = (id: string) => machine.perform({ type: 'hold_release', pos: pos(id) });
  /** Types a word of letters, each on its key, and counts its symbols. */
  const word = (...ids: string[]) => {
    const events = ids.flatMap(tap);
    accumulator.commit(events, false);
    accumulator.typed(events.map((e) => e.symbols).join(''), ids.length);
  };
  return { accumulator, tap, hold, release, word };
}

describe('the accumulator alone', () => {
  it('keeps a word’s trace when it ends, as it first came, and counts no word where none was', () => {
    const { accumulator, tap, word } = gather();
    word('LTR', 'RHR');
    accumulator.boundary(false);
    // The same word again, on other presses: its count goes up, its trace stays the first one.
    accumulator.commit([...tap('LTR'), ...tap('LHR'), ...tap('RHR')], false);
    accumulator.typed('la', 2);
    accumulator.boundary(false);
    accumulator.boundary(true);
    const { tables } = accumulator.finish();
    const t = tables.words.get('la');
    expect(
      t && {
        count: t.count,
        presses: t.presses,
        labels: t.keys.map((id) => tables.presses.presses[id].label),
      },
    ).toEqual({ count: 2, presses: 2, labels: ['l', 'a'] });
    expect(tables.stats.words).toBe(2);
    expect(tables.stats.symbols).toBe(4);
  });

  it('counts a press given as a space with space only, and as none of the word’s', () => {
    const { accumulator, tap, word } = gather();
    word('LTR');
    // `s` committed as the word's space, as the space bar's fallback press is.
    accumulator.commit(tap('LHR'), true);
    accumulator.boundary(false);
    const { tables } = accumulator.finish();
    expect(tables.presses.ngrams('with_space', 'unigram').total).toBe(2);
    expect(tables.presses.ngrams('no_space', 'unigram').total).toBe(1);
    expect(tables.words.get('l')?.presses).toBe(1);
    expect(Object.entries(tables.runs.handRuns)).toEqual([['1', 1]]);
  });

  it('keeps the runs going across words under bridge, and breaks them under reset and where nothing types', () => {
    const runs = (crossWord: 'reset' | 'bridge', hard: boolean) => {
      const { accumulator, word } = gather({ crossWord });
      // Five left-hand presses, then a right-hand one: `ls` on the ring finger, `rd`, then `t` on
      // the index finger that typed `d`, a word each, and `a`.
      word('LTR', 'LHR');
      accumulator.boundary(hard);
      word('LHM', 'LTI');
      accumulator.boundary(false);
      word('LHI');
      accumulator.boundary(false);
      word('RHR');
      // No boundary after `a`: a run still open at the end is counted by nothing.
      const { tables } = accumulator.finish();
      return {
        hand: Object.entries(tables.runs.handRuns),
        strings: [...tables.runs.handStrings],
        finger: Object.entries(tables.runs.fingerRuns),
      };
    };
    expect(runs('bridge', false)).toEqual({
      hand: [['5', 1]],
      strings: [['lsrdt', 1]],
      finger: [
        ['1', 1],
        ['2', 2],
      ],
    });
    expect(runs('reset', false)).toEqual({
      hand: [
        ['1', 1],
        ['2', 2],
      ],
      strings: [],
      finger: [
        ['1', 3],
        ['2', 1],
      ],
    });
    expect(runs('bridge', true)).toEqual({
      hand: [
        ['2', 1],
        ['3', 1],
      ],
      strings: [],
      finger: [
        ['1', 1],
        ['2', 2],
      ],
    });

    const layerRuns = (crossWord: 'reset' | 'bridge', hard: boolean) => {
      const { accumulator, tap, hold, release } = gather({ crossWord });
      // `1` twice on Numbers, a word each, with space held throughout, then `a`.
      accumulator.commit([...hold('L0'), ...tap('LHI')], false);
      accumulator.boundary(hard);
      accumulator.commit(tap('LHI'), false);
      accumulator.boundary(false);
      accumulator.commit([...release('L0'), ...tap('RHR')], false);
      return Object.entries(accumulator.finish().tables.runs.layerRuns);
    };
    expect(layerRuns('bridge', false)).toEqual([['2', 1]]);
    expect(layerRuns('reset', false)).toEqual([['1', 2]]);
    expect(layerRuns('bridge', true)).toEqual([['1', 2]]);
  });

  it('breaks the n-grams with space only where nothing types', () => {
    const bigrams = (hard: boolean) => {
      const { accumulator, word } = gather({ crossWord: 'reset' });
      word('LTR');
      accumulator.boundary(hard);
      word('RHR');
      accumulator.boundary(false);
      const log = accumulator.finish().tables.presses;
      return [log.ngrams('with_space', 'bigram').total, log.ngrams('no_space', 'bigram').total];
    };
    expect(bigrams(false)).toEqual([1, 0]);
    expect(bigrams(true)).toEqual([0, 0]);
  });

  it('sends every finger home when a word ends, for the travel counted a word at a time only', () => {
    const { accumulator, word } = gather();
    const top = ['LTR', 'LTM', 'LTI', 'RTI', 'RTM', 'RTR'];
    const fingers = top.map((id) => compiled.keys[compiled.keyIndex.get(id)!].finger);
    // The top row twice, a word each: every finger on it comes from home both times a word at a
    // time, and from its top key the second time otherwise, which is no travel.
    word(...top);
    accumulator.boundary(false);
    word(...top);
    accumulator.boundary(false);
    const { travel } = accumulator.finish().tables;
    const ratio = (f: (typeof fingers)[number]) => travel.resetAtWord[f] / travel.continuous[f];
    expect(new Set(fingers).size).toBe(6);
    expect(fingers.map(ratio)).toEqual(fingers.map(() => 2));
  });

  it('counts what nothing types in the stats’ own maps, ? and ! softly unless told others', () => {
    const { accumulator } = gather();
    for (const g of ['?', 'x', '!', 'x']) accumulator.untyped(g);
    const { tables, coverage } = accumulator.finish();
    expect(coverage).toEqual({
      unproducible: new Map([['x', 2]]),
      softDropped: new Map([
        ['?', 1],
        ['!', 1],
      ]),
      excludedByCase: ['excluded'],
    });
    expect(tables.stats.unproducible).toBe(coverage.unproducible);
    expect(tables.stats.soft_dropped).toBe(coverage.softDropped);

    const told = gather({ crossWord: 'reset', softSymbols: ['x'] }).accumulator;
    for (const g of ['?', 'x']) told.untyped(g);
    const { coverage: toldCoverage } = told.finish();
    expect([...toldCoverage.unproducible]).toEqual([['?', 1]]);
    expect([...toldCoverage.softDropped]).toEqual([['x', 1]]);
  });

  it('keeps the presses as events only when asked, a key let go among them but no keystroke', () => {
    const presses = (collectEvents: boolean) => {
      const { accumulator, hold, release } = gather({ crossWord: 'reset', collectEvents });
      const events = [...hold('L0'), ...release('L0')];
      accumulator.commit(events, false);
      const r = accumulator.finish();
      return { events, kept: r.events, keystrokes: r.tables.stats.keystrokes };
    };
    const asked = presses(true);
    expect(asked.events.map((e) => e.kind)).toEqual(['hold_press', 'hold_release']);
    expect(asked.kept).toEqual(asked.events);
    expect(asked.kept?.every((e, i) => e === asked.events[i])).toBe(true);
    expect(asked.keystrokes).toBe(1);
    expect(presses(false).kept).toBeUndefined();
  });
});
