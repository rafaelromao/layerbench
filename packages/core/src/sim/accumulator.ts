import { keyDistance } from '../geometry/distance.js';
import { FINGERS, type Finger, type FingerName, fingerName } from '../geometry/types.js';
import type { CompiledLayout } from '../layout/compile.js';
import { type PressId, recordPresses } from '../presses/press-log.js';
import {
  type FingerTravel,
  type HeldBefore,
  MAX_MOVE_GAP,
  type PressStream,
  type RunStats,
  type SimulationStats,
  type SimulationTables,
  type WordTrace,
} from '../tables/tables.js';
import type { KeyEvent } from './machine.js';

export interface Coverage {
  unproducible: Map<string, number>;
  softDropped: Map<string, number>;
  excludedByCase: string[];
}

/** What the accumulator reads of the simulation's options. */
export interface AccumulatorOptions {
  /**
   * `reset`: the runs and the n-grams without space break where each word ends. `bridge`: they run
   * on across words, and break only where a symbol nothing types does.
   */
  crossWord: 'reset' | 'bridge';
  /** Symbols treated as soft boundaries when unproducible (not counted as coverage failures). */
  softSymbols?: string[];
  collectEvents?: boolean;
}

/** The column each finger rests in, 0 the outer pinky's and 5 the inner one. */
const HOME_COLUMN: Record<Exclude<FingerName, 'thumb'>, number> = {
  pinky: 1,
  ring: 2,
  middle: 3,
  index: 4,
};

/**
 * The key each finger rests on: a finger's own column of the middle row, not the inner or outer one
 * it reaches for, and for a thumb the space bar it presses, else its innermost key.
 */
export function findHomeKeys(compiled: CompiledLayout): Record<Finger, number> {
  const home = {} as Record<Finger, number>;
  const space = compiled.keys[compiled.spaceKey];
  for (const f of FINGERS) {
    let best = -1;
    let bestScore = Infinity;
    compiled.keys.forEach((k, i) => {
      if (k.finger !== f) return;
      let score: number;
      const name = fingerName(f);
      if (name === 'thumb') score = k === space ? -1 : k.col;
      else score = Math.abs(k.row - 1) * 10 + Math.abs(k.col - HOME_COLUMN[name]);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0 && f.endsWith('T')) best = compiled.spaceKey;
    home[f] = best;
  }
  return home;
}

/**
 * What typing a text pressed, gathered as it is typed: the press log, the runs, the words, the
 * fingers' travel, the counts, and what nothing could type. It is given presses whose keys are
 * final, in the order they were made, and told where each word ends; it chooses nothing.
 */
export class Accumulator {
  private readonly presses = recordPresses();
  private readonly runs: RunStats = {
    handRuns: [],
    handStrings: new Map(),
    fingerRuns: [],
    layerRuns: [],
  };
  private readonly words = new Map<string, WordTrace>();
  private readonly travel: FingerTravel;
  private readonly homeKeys: Record<Finger, number>;
  private readonly lastFingerPos: Record<Finger, number>;
  private readonly lastFingerPosWord: Record<Finger, number>;
  /** The hold on each position held down, by its press. */
  private readonly heldPresses = new Map<number, PressId>();
  /** The holds let go of lately, each with how many presses had been made by then. */
  private readonly letGo: { press: PressId; at: number }[] = [];
  private readonly stats: SimulationStats;
  private runHand: 'L' | 'R' | 'both' | null = null;
  private runLen = 0;
  private runLabels: string[] = [];
  private runFinger: Finger | null = null;
  private runFingerLen = 0;
  private runLayer = -1;
  private runLayerLen = 0;
  private curWord: string[] = [];
  private curWordKeys: number[] = [];
  private curWordHolds: PressStream['holds'] = new Map();
  private curWordPresses = 0;
  private readonly events: KeyEvent[] = [];
  private readonly collectEvents: boolean;
  private readonly softSymbols: Set<string>;
  private readonly coverage: Coverage;

  constructor(
    private readonly compiled: CompiledLayout,
    private readonly options: AccumulatorOptions,
    excludedByCase: string[],
  ) {
    this.collectEvents = options.collectEvents ?? false;
    this.softSymbols = new Set(options.softSymbols ?? ['?', '!']);
    this.coverage = {
      unproducible: new Map(),
      softDropped: new Map(),
      excludedByCase,
    };
    this.homeKeys = findHomeKeys(compiled);
    this.lastFingerPos = { ...this.homeKeys };
    this.lastFingerPosWord = { ...this.homeKeys };
    const zero = () => Object.fromEntries(FINGERS.map((f) => [f, 0])) as Record<Finger, number>;
    this.travel = {
      continuous: zero(),
      resetAtWord: zero(),
      usage: zero(),
      byKey: { continuous: [], resetAtWord: [] },
      stream: { presses: [], holds: new Map() },
      rest: { ...this.homeKeys },
    };
    this.stats = {
      symbols: 0,
      words: 0,
      keystrokes: 0,
      space_presses: 0,
      layer_taps: 0,
      one_shot_activations: 0,
      wasted_one_shots: 0,
      hold_presses: 0,
      chords: 0,
      macro_presses: 0,
      adaptive_presses: 0,
      adaptive_trigger_hits: 0,
      repeat_presses: 0,
      per_layer: compiled.layers.map(() => 0),
      unproducible: this.coverage.unproducible,
      soft_dropped: this.coverage.softDropped,
    };
  }

  /**
   * Presses enter the tables in the order they were made. A space's, or any press given as one, is
   * counted with space only, and is none of the word's keys.
   */
  commit(events: readonly KeyEvent[], isSpace: boolean): void {
    const c = this.compiled;
    for (const ev of events) {
      if (this.collectEvents) this.events.push(ev);
      if (ev.kind === 'hold_release') {
        const held = this.heldPresses.get(ev.pos);
        if (held !== undefined)
          this.letGo.push({ press: held, at: this.travel.stream.presses.length });
        this.heldPresses.delete(ev.pos);
        continue;
      }
      const st = this.stats;
      st.keystrokes++;
      st.per_layer[ev.layer] = (st.per_layer[ev.layer] ?? 0) + 1;
      if (ev.kind === 'hold_press') st.hold_presses++;
      if (ev.kind === 'chord') st.chords++;
      if (ev.keyKind === 'layer_tap') st.layer_taps++;
      if (ev.leafKind === 'sl') st.one_shot_activations++;
      if (ev.wastedOneShot) st.wasted_one_shots++;
      if (ev.leafKind === 'macro') st.macro_presses++;
      // A chord counts as the kind of key its binding acted as, for adaptive keys and repeats. Layer
      // taps stay the keys' own: that statistic counts a combo as a combo (see presses/layer-taps).
      const acts = ev.actsAs ?? ev.keyKind;
      if (acts === 'adaptive') {
        st.adaptive_presses++;
        if (ev.producerKind === 'adaptive') st.adaptive_trigger_hits++;
      }
      if (acts === 'repeat') st.repeat_presses++;
      if (ev.keyKind === 'space') st.space_presses++;
      const id = this.presses.press(ev, ev.keyKind === 'space' || isSpace ? 'with_space' : 'both');
      const pos = c.positions[ev.pos];
      this.recordMove(id);
      if (ev.kind === 'hold_press') this.heldPresses.set(ev.pos, id);
      // finger travel & usage, by finger and by the key the finger went to
      const byKey = this.travel.byKey;
      byKey.continuous[id] ??= pos.members.map(() => 0);
      byKey.resetAtWord[id] ??= pos.members.map(() => 0);
      pos.members.forEach((member, slot) => {
        const key = c.keys[member];
        const f = key.finger;
        this.travel.usage[f]++;
        const prev = this.lastFingerPos[f];
        if (prev >= 0) {
          const d = keyDistance(c.keys[prev], key, 'euclid') ?? 0;
          this.travel.continuous[f] += d;
          byKey.continuous[id][slot] += d;
        }
        this.lastFingerPos[f] = member;
        const prevW = this.lastFingerPosWord[f];
        if (prevW >= 0) {
          const d = keyDistance(c.keys[prevW], key, 'euclid') ?? 0;
          this.travel.resetAtWord[f] += d;
          byKey.resetAtWord[id][slot] += d;
        }
        this.lastFingerPosWord[f] = member;
      });
      if (ev.keyKind === 'space' || isSpace) continue;
      const on = this.travel.stream.holds.get(this.travel.stream.presses.length - 1);
      const own = on?.filter((h) => this.curWordKeys.includes(h.press));
      if (own?.length) this.curWordHolds.set(this.curWordKeys.length, own);
      this.curWordKeys.push(id);
      this.curWordPresses++;
      // same-hand runs
      const hand = pos.hand;
      if (hand === this.runHand && hand !== 'both') {
        this.runLen++;
        this.runLabels.push(ev.label);
      } else {
        this.flushHandRun();
        this.runHand = hand;
        this.runLen = hand === 'both' ? 0 : 1;
        this.runLabels = [ev.label];
      }
      const finger = pos.fingers.length === 1 ? pos.fingers[0] : null;
      if (finger !== null && finger === this.runFinger) this.runFingerLen++;
      else {
        this.flushFingerRun();
        this.runFinger = finger;
        this.runFingerLen = finger === null ? 0 : 1;
      }
      if (ev.layer === this.runLayer) this.runLayerLen++;
      else {
        this.flushLayerRun();
        this.runLayer = ev.layer;
        this.runLayerLen = 1;
      }
    }
  }

  /**
   * A press, in order, with any key a finger was on till just before: one held down, or let go of
   * since. The finger starts back from it only when it lets go.
   */
  private recordMove(press: PressId): void {
    const { letGo, heldPresses } = this;
    const { presses, holds } = this.travel.stream;
    const at = presses.length;
    while (letGo.length > 0 && at - letGo[0].at > MAX_MOVE_GAP) letGo.shift();
    if (letGo.length > 0 || heldPresses.size > 0) {
      const on: HeldBefore[] = [];
      for (const held of heldPresses.values()) on.push({ press: held, gap: 0 });
      // The last let go of first: a finger comes from the latest key it was on.
      for (let i = letGo.length - 1; i >= 0; i--)
        on.push({ press: letGo[i].press, gap: at - letGo[i].at });
      holds.set(at, on);
    }
    presses.push(press);
  }

  /** A token was typed: its text joins the word, and its symbols count with and without space. */
  typed(text: string, symbols: number): void {
    this.curWord.push(text);
    for (let k = 0; k < symbols; k++) {
      this.presses.symbol('both');
    }
    this.stats.symbols += symbols;
  }

  /** A space was typed: a symbol counted with space only, as every space is. */
  space(): void {
    this.presses.symbol('with_space');
  }

  /** A symbol nothing types: counted as dropped, as a soft one where it is one of `softSymbols`. */
  untyped(symbol: string): void {
    const soft = this.softSymbols.has(symbol);
    const map = soft ? this.coverage.softDropped : this.coverage.unproducible;
    map.set(symbol, (map.get(symbol) ?? 0) + 1);
  }

  /**
   * The word ends: its trace is kept, the first time it comes, with the presses committed since the
   * last boundary. Under `reset`, or at a hard boundary (a symbol nothing types), the runs and the
   * n-grams without space break there; at a hard one those with space break too. Every finger
   * starts the next word from its home key, for the travel counted a word at a time.
   */
  boundary(hard: boolean): void {
    if (this.curWord.length) {
      const w = this.curWord.join('');
      const t = this.words.get(w);
      if (t) t.count++;
      else
        this.words.set(w, {
          word: w,
          count: 1,
          presses: this.curWordPresses,
          keys: this.curWordKeys.slice(),
          ...(this.curWordHolds.size > 0 && { holds: this.curWordHolds }),
        });
      this.stats.words++;
    }
    this.curWord = [];
    this.curWordKeys = [];
    this.curWordHolds = new Map();
    this.curWordPresses = 0;
    if (this.options.crossWord === 'reset' || hard) {
      this.presses.boundary('no_space');
      this.flushHandRun();
      this.flushFingerRun();
      this.flushLayerRun();
    }
    if (hard) {
      this.presses.boundary('with_space');
    }
    for (const f of FINGERS) this.lastFingerPosWord[f] = this.homeKeys[f];
  }

  /**
   * The tables, the press log sealed, with the coverage and the presses made when they were asked
   * for. Nothing is flushed here: a run still open at the end of a text typed under `bridge` is not
   * counted.
   */
  finish(): { tables: SimulationTables; coverage: Coverage; events: KeyEvent[] | undefined } {
    const tables: SimulationTables = {
      presses: this.presses.seal(),
      runs: this.runs,
      words: this.words,
      travel: this.travel,
      stats: this.stats,
    };
    return {
      tables,
      coverage: this.coverage,
      events: this.collectEvents ? this.events : undefined,
    };
  }

  private flushHandRun(): void {
    if (this.runLen > 0) {
      this.runs.handRuns[this.runLen] = (this.runs.handRuns[this.runLen] ?? 0) + 1;
      if (this.runLen >= 4) {
        const s = this.runLabels.join('');
        this.runs.handStrings.set(s, (this.runs.handStrings.get(s) ?? 0) + 1);
      }
    }
    this.runLen = 0;
    this.runLabels = [];
    this.runHand = null;
  }

  private flushFingerRun(): void {
    if (this.runFingerLen > 0)
      this.runs.fingerRuns[this.runFingerLen] = (this.runs.fingerRuns[this.runFingerLen] ?? 0) + 1;
    this.runFingerLen = 0;
    this.runFinger = null;
  }

  private flushLayerRun(): void {
    if (this.runLayerLen > 0 && this.runLayer > 0)
      this.runs.layerRuns[this.runLayerLen] = (this.runs.layerRuns[this.runLayerLen] ?? 0) + 1;
    this.runLayerLen = 0;
    this.runLayer = -1;
  }
}
