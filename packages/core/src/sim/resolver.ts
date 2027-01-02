import type { Finger } from '../geometry/types.js';
import type { CompiledLayout } from '../layout/compile.js';
import { shiftKeysOffered } from '../layout/parts.js';
import {
  type ActivatorDef,
  type Binding,
  type BindingKind,
  type DoubledWay,
  MAX_CONDITION_LAYERS,
  type Mod,
  type ModChoice,
  modsMet,
  type TypingPathEntry,
} from '../layout/types.js';
import { chordEffort, cyanophageEffort } from '../rules/effort.js';
import type { SimulationTables } from '../tables/tables.js';
import { Accumulator, type Coverage } from './accumulator.js';
import {
  type ActivatorCandidate,
  discoverActivators,
  discoverWaysOut,
  standInPeers,
} from './activators.js';
import {
  type Choosable,
  chooseKeys,
  compareCost,
  type PressCost,
  type PressMeasure,
  pressMeasure,
} from './choice.js';
import { type Action, type KeyEvent, Machine, peelBinding, type Snapshot } from './machine.js';
import {
  enumerateProducers,
  type Producer,
  type ProducerIndex,
  pressesCombo,
  repeatProducers,
} from './producers.js';

export interface SimulateOptions {
  caseMode: 'fold' | 'model';
  crossWord: 'reset' | 'bridge';
  repeatPolicy?: 'repeat_key' | 'tap_twice';
  typingPaths?: Record<string, TypingPathEntry[]>;
  activators?: Record<string, ActivatorDef[]>;
  /** Symbols treated as soft boundaries when unproducible (not counted as coverage failures). */
  softSymbols?: string[];
  maxSymbols?: number;
  collectEvents?: boolean;
  /** Per-key effort is not needed here; kept for API symmetry. */
  producerIndex?: ProducerIndex;
}

/** A run of presses with no space in it enters the tables in pieces of at most this many. */
const WORD_LIMIT = 128;

/**
 * How many presses more than its own a character typed again on the key that just typed it counts
 * for, where a Repeat key is a way to type it: three in all, so two taps on two fingers, as a layer
 * key and Repeat, are better than one finger tapping the same key twice. It is the key pressed
 * twice in a row that is tapped again: a press between the two, a layer's or a Shift's, is none, and
 * a key that types something else the second time, an adaptive key, is not tapped again either.
 */
const REPEATED_TAP_EXTRA = 2;

/** How many times a way of typing a symbol is tried, each time with other modifiers held. */
const MOD_TRIES = 8;

/**
 * How many choices of the presses that give Shift a way of typing a symbol is tried with. The
 * one-shot Shifts count as one press, the others standing in for it, so a way rarely has more: a
 * shifted accent and its capital on a board with several held Shifts. Past it, the presses after the
 * first that `holdMod` finds are not tried for the earlier times the way asks for Shift.
 */
const SHIFT_TRIES = 16;

/** Layer taps another key can make instead: nothing they do depends on which key it was. */
const STAND_IN_KINDS: ReadonlySet<BindingKind> = new Set(['sl', 'tog', 'to']);

/**
 * How many layers left on may be left one after another for a character, as `activate` goes through
 * so many to bring one on.
 */
const LEAVE_DEPTH = 3;

const NO_KEYS: ReadonlySet<number> = new Set();

/** How many routes to its layers a way is tried by, once its first presses a key out of reach. */
const ROUTE_TRIES = 16;

/** The key pressed once a layer is on, and the layer it is on: what the layer is brought on for. */
interface NextPress {
  pos: number;
  layer: number;
}

/** A press that gives a modifier: a key tapped as a sticky one or held, or a combo tapped. */
type ModPress = { type: 'tap' | 'hold'; pos: number } | { type: 'chord'; combo: number };

/** Either Shift: what a capital asks for, the left or the right one alike. */
const isShiftMod = (mod: Mod) => mod === 'LSHIFT' || mod === 'RSHIFT';
const asksForShift = (choice: readonly Mod[]) => choice.some(isShiftMod);

/** A choice names the modifiers that actually satisfy it. Generic Shift names both sides. */
function choiceMet(choice: ModChoice, held: ReadonlySet<Mod>): boolean {
  return modsMet(choice, held);
}

/** A press that changed the layers that are on, and what it takes to try it on another key. */
interface LayerPress {
  /** The press, when it was one tap or one hold. */
  tapped: KeyEvent | null;
  /** Where the board was just before a tap other keys could make too. */
  before: Snapshot | null;
  /** The kind of that tap, which another key's has to be too. */
  kind: BindingKind | null;
}

/** Presses that leave a layer left on, with a token typed after them or not, and the board then. */
interface Leaving {
  events: KeyEvent[];
  /** Physical keys pressed, each key of a chord counted. */
  presses: number;
  /** Whether a press of it could not be made as it came (`withinReach`). */
  rerouted: boolean;
  cost: PressCost;
  state: Snapshot;
  holds: number[];
}

/** A press of the word another key could make: where it is, and every key's event for it. */
interface WordSlot extends Choosable {
  /** Index of the press's event in the word. */
  event: number;
  /** The planner's event first, then the other keys'. */
  options: KeyEvent[];
}

export { findHomeKeys } from './accumulator.js';
export type { Coverage };

export interface SimulationResult {
  tables: SimulationTables;
  coverage: Coverage;
  events?: KeyEvent[];
  producers: ProducerIndex;
}

/**
 * A tier with its dead keys' ways put last, as a tier of their own: an accented letter that a key,
 * a macro or a combo types whole is typed that way wherever it works, and the dead key and the
 * letter only where none does.
 */
function deadKeysLast(tier: Producer[]): Producer[][] {
  const dead = tier.filter((p) => p.kind === 'deadkey');
  if (dead.length === 0 || dead.length === tier.length) return [tier];
  return [tier.filter((p) => p.kind !== 'deadkey'), dead];
}

/** Either Shift is the one modifier known to be had; a way that needs another may not work. */
const eitherShift = (choice: readonly Mod[]) =>
  choice.includes('LSHIFT') && choice.includes('RSHIFT');

/** Whether a way types its character whatever came before, with no modifier but either Shift. */
const unconditional = (p: Producer): boolean =>
  !p.dynamic &&
  [...(p.mods ?? []), ...(p.deadMods ?? [])].every(eitherShift) &&
  !p.afterAny?.length &&
  !p.afterTags?.length;
/**
 * Text → physical key events → n-gram tables.
 */
export class Simulator {
  readonly machine: Machine;
  readonly index: ProducerIndex;
  private readonly activators: Map<number, ActivatorCandidate[]>;
  /** The presses that may turn off a layer left on by a toggle or a switch. */
  private readonly waysOut: readonly ActivatorCandidate[];
  /**
   * The tokens no way out types, each with the board it was tried on: what can be typed depends on
   * nothing else, and a text may ask for the same one at every other character.
   */
  private readonly noWayOut = new Set<string>();
  private readonly shiftActivation: boolean;
  /** For each layer tap, the keys after it that could make the same tap. */
  private readonly peers: Map<ActivatorCandidate, ActivatorCandidate[]>;
  /** What a choice between keys is measured by. */
  private readonly measure: PressMeasure;
  /** For the token being typed: a layer tap the planner made, and the same tap on other keys. */
  private readonly standIns = new Map<KeyEvent, KeyEvent[]>();
  private readonly userPaths = new Map<string, TypingPathEntry[]>();
  private readonly plannerHolds = new Set<number>();
  /** Keys that must remain held while a prerequisite layer is reached. */
  private readonly protectedHolds = new Set<number>();
  /** Conditional layers being brought on by their conditions, outermost first. */
  private readonly conditionsOpen = new Set<number>();
  /**
   * For the way being tried, each choice of more than one modifier in the order it comes up: the
   * modifier it starts from, and the one it took of how many. A way that fails is tried again with
   * the last choice that has another modifier left taking the next one (`tryProducer`).
   */
  private readonly modStarts: number[] = [];
  private readonly modPicks: { took: number; of: number }[] = [];
  /**
   * For the way being tried, the keys it pressed while a modifier was held on them or on a thumb of
   * their hand, as the Shift key held for a capital is then tapped for the layer the capital is on:
   * no modifier is held on them, or on a thumb of their hand, when the way is tried again
   * (`tryProducer`).
   */
  private readonly modAvoid = new Set<number>();
  /**
   * Whether the key a producer takes its Shift from is a choice of the word: on a layout with
   * more than one key or combo that gives Shift. A way that asks for Shift is then
   * tried with each of them, and the cheapest is kept (`cheapest`).
   */
  private readonly shiftChoice: boolean;
  /**
   * The keys that may give Shift on some layer, and the combos: every one whose binding names a
   * Shift anywhere in it, in order. The only ones `holdMod` looks at for a Shift.
   */
  private readonly shiftKeys: number[];
  private readonly shiftCombos: CompiledLayout['combos'];
  /** Every key, in order: where `holdMod` looks for any other modifier. */
  private readonly allKeys: number[];
  /**
   * For the way being tried, each time it asks for Shift (a shifted accent, then its letter, say):
   * which of the presses that give it the way takes, in `holdMod`'s order, and how many there were.
   * `shiftAt` counts the times so far in the try.
   */
  private readonly shiftPicks: number[] = [];
  /** `holdMod`'s presses found, and the other one-shot Shifts, kept from call to call. */
  private readonly modFound: ModPress[] = [];
  private readonly stickyOthers: number[] = [];
  private readonly shiftsFound: number[] = [];
  private shiftAt = 0;
  private readonly fold: boolean;
  /** The Repeat keys' producers, which are used only where their layer is reached directly. */
  private readonly repeatSet: ReadonlySet<Producer>;
  /**
   * Set while a Repeat key's way is tried: `activate` then reaches its layer only by a key on a
   * layer already on, never by way of another layer.
   */
  private directOnly = false;
  /**
   * Set while a way is tried again by the keys within reach (`byRoutes`): a layer key it holds then
   * comes up as soon as it is in the way of the next press.
   */
  private reachOnly = false;
  /** The key the way being tried pressed out of reach of a layer key held, if any (`withinReach`). */
  private tooFar: number | null = null;
  /** Whether the way taken last could not be pressed as it came, and was found another route. */
  private rerouted = false;
  /** How many routes to a layer that try passes over, those before it having failed. */
  private routesToSkip = 0;
  private readonly repeatPolicy: 'repeat_key' | 'tap_twice';
  /**
   * The ways a doubled letter is typed that the layout declared, those on, in the order they are
   * tried; null when it left it to its repeat policy. A policy given in the options is the one
   * used, whatever the layout declared.
   */
  private readonly doubledWays: readonly DoubledWay[] | null;

  /**
   * Where the presses go once their keys are chosen: the press log and the other tables, gathered
   * as the text is typed. It is told where each word ends, and chooses nothing.
   */
  private readonly accumulator: Accumulator;

  // the word waiting
  /**
   * The word being typed, kept until it ends: its presses enter the tables then, in the order they
   * were made, once each key a choice was left to is chosen (`commitWord`).
   */
  private readonly word: KeyEvent[] = [];
  /** The position of each of the word's presses, a choosable one at the planner's key. */
  private readonly wordKeys: number[] = [];
  /** The word's presses that another key could make. */
  private readonly slots: WordSlot[] = [];

  readonly compiled: CompiledLayout;
  /** The layout with every US pair it has; `compiled` holds only those it relies on. */
  private readonly everyPair: CompiledLayout;
  /** `everyPair`'s producers, listed once a second pass asks for them. */
  private everyIndex: ProducerIndex | null = null;
  /** Set while the second pass types a character by what only a US pair gives. */
  private assuming = false;
  /** Releases of holds by tries that typed nothing, to enter the word with what is typed next. */
  private readonly letGo: KeyEvent[] = [];

  constructor(
    layout: CompiledLayout,
    readonly options: SimulateOptions,
  ) {
    const compiled = withReliedPairs(layout);
    this.compiled = compiled;
    this.everyPair = layout;
    this.machine = new Machine(compiled, options.caseMode === 'fold');
    this.fold = options.caseMode === 'fold';
    this.shiftChoice = shiftKeysOffered(compiled.layout) > 1;
    const namesShift = (b: Binding) => JSON.stringify(b).includes('SHIFT');
    this.allKeys = compiled.keys.map((_, pos) => pos);
    this.shiftKeys = this.allKeys.filter((pos) =>
      compiled.layers.some((l) => namesShift(l.bindings[pos])),
    );
    this.shiftCombos = compiled.combos.filter((c) => namesShift(c.binding));
    this.index = options.producerIndex ?? enumerateProducers(compiled, options.caseMode);
    this.repeatSet = new Set(repeatProducers(this.index));
    this.repeatPolicy =
      options.repeatPolicy ??
      (compiled.layout.repeatPolicy?.doubledLetters === 'tapTwice' ? 'tap_twice' : 'repeat_key');
    this.doubledWays = options.repeatPolicy ? null : compiled.doubledWays;
    this.accumulator = new Accumulator(
      compiled,
      options,
      this.index.excludedByCase.map((p) => p.id),
    );
    for (const [sym, entries] of Object.entries(
      options.typingPaths ?? compiled.layout.typingPaths ?? {},
    )) {
      this.userPaths.set(this.fold ? sym.toLowerCase() : sym, entries);
    }
    this.activators = discoverActivators(
      compiled,
      options.activators ?? compiled.layout.activators ?? {},
    );
    this.shiftActivation = [...this.activators.values()].some((candidates) =>
      candidates.some((candidate) => candidate.requiredMods?.some(asksForShift)),
    );
    this.waysOut = discoverWaysOut(compiled, this.activators);
    this.peers = standInPeers(this.activators);
    // Effort of a press at each position, a chord's keys at their shares, on cyanophage's own grid.
    const effort = cyanophageEffort(compiled);
    const pressEffort = compiled.positions.map((p) =>
      chordEffort(p.members.map((m) => effort[compiled.keys[m].id] ?? 1)),
    );
    this.measure = pressMeasure(compiled, pressEffort);
  }

  // ---------------------------------------------------------------- planning

  /**
   * The ways to type a token, in tiers: the first tier that works is used, and inside it the
   * cheapest way, whether it uses a key or a typing combo. A dead key's ways go last, for where
   * nothing types the accented letter whole (`deadKeysLast`). Otherwise one tier, except for a
   * doubled letter of a layout that declared how those are typed, which tries each way that is on
   * in turn: the repeat key's, then tapping the key again. An assumed way is left to the second
   * pass (`assumedFor`), unless the user's typing path names it.
   */
  private candidatesFor(token: string): Producer[][] {
    if (this.assuming) return this.assumedFor(token);
    const doubled = this.repeatsLast(token);
    const [symbol, ordinary] = this.ordinaryFor(token);
    const repeats = doubled ? repeatProducers(this.index) : [];
    const ways = this.doubledWays;
    const handSet = (this.userPaths.get(symbol)?.length ?? 0) > 0;
    const tiers = this.tiersFor(symbol, ordinary, repeats, doubled, ways);
    const named = new Set((this.userPaths.get(symbol) ?? []).map((e) => e.producer));
    const own = tiers.map((t) => t.filter((p) => !p.assumed || named.has(p.id)));
    return (handSet ? own : own.flatMap(deadKeysLast)).filter((t) => t.length > 0);
  }

  /**
   * The ways the second pass tries: those only a US pair gives. None where the user's typing path
   * turns off every way that types the character whatever came before. Where a US pair gives the
   * character, a conditional authored way the first pass refused is tried last.
   */
  private assumedFor(token: string): Producer[][] {
    if (this.everyPair.shiftPairs.size === 0) return [];
    this.everyIndex ??= enumerateProducers(this.everyPair, this.options.caseMode);
    const [symbol, every] = this.ordinaryFor(token, this.everyIndex);
    const authored = this.ordinaryFor(token)[1].filter((p) => !p.assumed);
    const off = new Set(
      (this.userPaths.get(symbol) ?? []).filter((e) => e.enabled === false).map((e) => e.producer),
    );
    const always = authored.filter(unconditional);
    if (always.length > 0 && always.every((p) => off.has(p.id))) return [];
    const ids = new Set(authored.map((p) => p.id));
    const list = this.applyUserOrder(
      symbol,
      every.filter((p) => !ids.has(p.id)),
    );
    const handSet = (this.userPaths.get(symbol)?.length ?? 0) > 0;
    const tiers = handSet ? [list] : deadKeysLast(list);
    if ([...this.everyPair.shiftPairs.values()].includes(symbol)) {
      const conditional = this.applyUserOrder(
        symbol,
        authored.filter((p) => !unconditional(p) && !off.has(p.id)),
      );
      if (conditional.length > 0) tiers.push(conditional);
    }
    return tiers.filter((t) => t.length > 0);
  }

  /** Whether the token is the symbol just typed: a doubled letter. */
  private repeatsLast(token: string): boolean {
    const last = this.machine.state.lastSymbol;
    if (last === null) return false;
    return last === token;
  }

  private tiersFor(
    symbol: string,
    ordinary: Producer[],
    repeats: Producer[],
    doubled: boolean,
    ways: readonly DoubledWay[] | null,
  ): Producer[][] {
    if (ways === null) {
      const list = this.repeatPolicy === 'repeat_key' ? [...repeats, ...ordinary] : ordinary;
      return [this.applyUserOrder(symbol, list)];
    }
    if (!doubled) return [this.applyUserOrder(symbol, ordinary)];
    // A symbol with an order of its own keeps it for its doubled letter: the rule only says whether
    // the repeat key is among the ways.
    if ((this.userPaths.get(symbol)?.length ?? 0) > 0) {
      const list = ways.includes('repeatKey') ? [...repeats, ...ordinary] : ordinary;
      return [this.applyUserOrder(symbol, list)];
    }
    return ways
      .map((way) => (way === 'repeatKey' ? repeats : ordinary))
      .filter((tier) => tier.length > 0);
  }

  /** The symbol a token's typing paths are kept under, and the producers that type it directly. */
  private ordinaryFor(token: string, index = this.index): [symbol: string, producers: Producer[]] {
    const out: Producer[] = [];
    const base = index.bySymbol.get(token) ?? [];
    if (!this.fold) {
      const lower = token.toLowerCase();
      if (lower !== token) {
        const lowerProducers = index.bySymbol.get(lower) ?? [];
        out.push(...lowerProducers);
        out.push(...base);
        // A capital is its letter with Shift held, on a key and on a combo alike.
        for (const p of lowerProducers) {
          if (p.kind === 'repeat') continue;
          out.push({
            ...p,
            id: `${p.id}+shift`,
            mods: [...(p.mods ?? []), ['LSHIFT', 'RSHIFT']],
            cost: p.cost + 1,
          });
        }
        return [lower, out];
      }
    }
    out.push(...base);
    return [token, out];
  }

  private applyUserOrder(symbol: string, list: Producer[]): Producer[] {
    const entries = this.userPaths.get(symbol);
    if (!entries || !list.length) return list;
    const byId = new Map(list.map((p) => [p.id, p]));
    const ordered: Producer[] = [];
    const disabled = new Set<string>();
    const last = this.machine.state.lastSymbol;
    for (const e of entries) {
      if (e.enabled === false) {
        disabled.add(e.producer);
        continue;
      }
      if (
        e.when?.afterAny &&
        (last === null ||
          !e.when.afterAny.some((a) => a === last || a.toLowerCase() === last.toLowerCase()))
      ) {
        disabled.add(e.producer);
        continue;
      }
      const p = byId.get(e.producer);
      if (p && !ordered.includes(p)) ordered.push(p);
    }
    for (const p of list) if (!ordered.includes(p) && !disabled.has(p.id)) ordered.push(p);
    return ordered;
  }

  /** Bring a layer on, for the `next` press, by the first way into it that works. */
  private activate(target: number, events: KeyEvent[], depth: number, next: NextPress): boolean {
    if (depth > 2) return false;
    const m = this.machine;
    if (m.isLayerActive(target)) return true;
    const list = this.activators.get(target);
    // A layer that comes on only as others do together is not reached by one key.
    if (!list) return !this.directOnly && this.activateWhen(target, events, depth, next);
    const top = m.highestActiveLayer();
    const own = list
      .filter((c) => c.from === undefined || c.from === top)
      .sort((a, b) => {
        const aTop = a.viaLayer === top ? 0 : m.isLayerActive(a.viaLayer) ? 1 : 2;
        const bTop = b.viaLayer === top ? 0 : m.isLayerActive(b.viaLayer) ? 1 : 2;
        if (aTop !== bTop) return aTop - bTop;
        return a.order - b.order;
      });
    const ranked = own.some((c) => c.combo !== undefined) ? this.chordsYield(own) : own;
    for (const cand of ranked) {
      const snap = m.state.snapshot();
      const startLen = events.length;
      const holdsBefore = new Set(this.plannerHolds);
      const modHolds: number[] = [];
      const pressed = this.pressLayerKey(cand, events, modHolds, depth);
      if (pressed && m.isLayerActive(target)) {
        const { tapped, before, kind } = pressed;
        if (before && kind && tapped) {
          this.offerStandIns(tapped, kind, this.peers.get(cand) ?? [], before, top);
          this.tapWithinReach(tapped, events);
        }
        if (this.leadsTo(next, target, events)) {
          // A held modifier acquired only for the activator need not affect the lowercase
          // output. Producer modifiers were acquired separately and remain held.
          for (const pos of modHolds) {
            if (this.fold) events.push(...m.perform({ type: 'hold_release', pos }));
            else this.plannerHolds.add(pos);
          }
          return true;
        }
      }
      m.state.restore(snap);
      m.recomputeMask();
      events.length = startLen;
      this.plannerHolds.clear();
      for (const p of holdsBefore) this.plannerHolds.add(p);
    }
    // The machine turns a conditional layer off however else it came on: its condition may still.
    return !this.directOnly && this.activateWhen(target, events, depth, next);
  }

  /**
   * Press a key or a combo that changes the layers that are on, once the modifiers it needs are held
   * and the layer it is on is brought on. Null when it cannot be pressed from here or types
   * something; the caller then puts the board back. The modifiers held are added to `modHolds`, for
   * the caller to let go.
   */
  private pressLayerKey(
    cand: ActivatorCandidate,
    events: KeyEvent[],
    modHolds: number[],
    depth: number,
  ): LayerPress | null {
    const m = this.machine;
    if (cand.requiredMods?.length) {
      const keys = cand.combo === undefined ? [cand.pos] : this.compiled.combos[cand.combo].keys;
      if (!this.ensureMods(cand.requiredMods, events, modHolds, new Set(keys))) return null;
    }
    // The key is on a layer that is on: a layer reached by way of another is not reached directly.
    if (!m.isLayerActive(cand.viaLayer)) {
      const next = { pos: cand.pos, layer: cand.viaLayer };
      if (this.directOnly || !this.activate(cand.viaLayer, events, depth + 1, next)) return null;
    }
    // A gated `mo` presses only while its gate is on: the gate is brought on first, for the
    // candidate's own press. When the gate hides the candidate's key, the hold is pressed first,
    // while the gate is still down, and the gate brought up after it: the hold's layer joins the
    // mask once the gate is up. The board is put back when neither ordering can press the key.
    if (cand.requiresLayer !== undefined && !m.isLayerActive(cand.requiresLayer)) {
      const gate = cand.requiresLayer;
      const snap = m.state.snapshot();
      const startLen = events.length;
      const holdsBefore = new Set(this.plannerHolds);
      const next = { pos: cand.pos, layer: cand.viaLayer };
      const rollback = () => {
        m.state.restore(snap);
        m.recomputeMask();
        events.length = startLen;
        this.plannerHolds.clear();
        for (const p of holdsBefore) this.plannerHolds.add(p);
      };
      if (this.directOnly || this.activate(gate, events, depth + 1, next)) {
        const occupied =
          cand.combo === undefined
            ? m.state.held.has(cand.pos)
            : this.compiled.combos[cand.combo].keys.some((pos) => m.state.held.has(pos));
        const pressed = occupied ? null : this.pressKey(cand, events);
        if (pressed) return pressed;
        rollback();
      }
      if (!this.directOnly) {
        const held = this.pressKey(cand, events);
        if (held && m.state.held.has(cand.pos)) {
          this.protectedHolds.add(cand.pos);
          let activated: boolean;
          try {
            activated = this.activate(gate, events, depth + 1, next);
          } finally {
            this.protectedHolds.delete(cand.pos);
          }
          if (activated && m.isLayerActive(gate) && m.state.held.has(cand.pos)) return held;
        }
      }
      rollback();
      return null;
    }
    return this.pressKey(cand, events);
  }

  /** Press a way into its layer, on the layers that are on: null when it cannot be pressed here. */
  private pressKey(cand: ActivatorCandidate, events: KeyEvent[]): LayerPress | null {
    const m = this.machine;
    const press: LayerPress = { tapped: null, before: null, kind: null };
    // When a way is tried again by the keys within reach (`byRoutes`), another key may do.
    if (this.reachOnly && this.outOfReach(cand.pos, this.plannerHolds)) return null;
    // A key already held cannot be pressed again: the gate may have been brought on by a way
    // that holds it. The candidate is refused so the caller tries another way.
    if (this.protectedHolds.has(cand.pos)) return null;
    if (cand.combo !== undefined) {
      // A combo's keys pressed together, on a layer it fires on, typing nothing.
      if (!m.comboAvailable(cand.combo)) return null;
      // A combo is refused whole when any of its keys is already held.
      if (this.compiled.combos[cand.combo].keys.some((pos) => this.protectedHolds.has(pos)))
        return null;
      const evs = m.perform({
        type: 'chord',
        combo: cand.combo,
        hold: cand.mode === 'hold',
        ...(cand.taps ? { taps: cand.taps } : {}),
      });
      if (evs.some((e) => e.symbols.length)) return null;
      events.push(...evs);
      return press;
    }
    const r = m.resolve(cand.pos);
    if (r.layer !== cand.viaLayer) return null;
    let peeled = peelBinding(m, r.binding, cand.mode);
    // A tap dance is the branch its taps choose, one inside it too; held, it is pressed once.
    const taps = cand.mode === 'hold' ? 1 : (cand.taps ?? 1);
    for (let deep = 0; peeled.kind === 'tap_dance' && deep < 8; deep++) {
      const branch: Binding | undefined =
        peeled.bindings[Math.min(taps, peeled.bindings.length) - 1];
      if (!branch) break;
      peeled = peelBinding(m, branch, cand.mode);
    }
    const kinds =
      cand.mode === 'hold'
        ? ['mo', 'lt', 'sl', 'tog', 'to']
        : ['sl', 'tog', 'to', 'adaptive', 'macro'];
    if (!kinds.includes(peeled.kind)) return null;
    // A one-shot, toggle or switch on a tap-hold's hold: held past its term, then let go.
    const heldThenLetGo = cand.mode === 'hold' && STAND_IN_KINDS.has(peeled.kind);
    // Another key stands in for one tap, not for a tap dance's taps.
    if (!heldThenLetGo && !cand.taps && this.peers.has(cand) && STAND_IN_KINDS.has(peeled.kind)) {
      press.before = m.state.snapshot();
      press.kind = peeled.kind;
    }
    const action: Action =
      cand.mode === 'hold'
        ? { type: 'hold_press', pos: cand.pos }
        : { type: 'tap', pos: cand.pos, ...(cand.taps ? { taps: cand.taps } : {}) };
    const evs = m.perform(action);
    if (heldThenLetGo) evs.push(...m.perform({ type: 'hold_release', pos: cand.pos }));
    if (evs.some((e) => e.symbols.length)) return null;
    events.push(...evs);
    if (cand.mode === 'hold' && !heldThenLetGo) this.plannerHolds.add(cand.pos);
    if (evs.length === 1) press.tapped = evs[0];
    return press;
  }

  /**
   * The ways into a layer where a chord is among them, from their own order. A chord presses each
   * of its keys, so a later way of fewer keys that does the same goes ahead of it: a redundant
   * combo does not pre-empt a key. So does one over a way that cannot be pressed with what is held.
   * The same is a way of the same kind, pressed on a layer that is on with no modifier: a hold is
   * not a one-shot, and a way that switches or leaves on another layer is not one that does not.
   */
  private chordsYield(ways: ActivatorCandidate[]): ActivatorCandidate[] {
    const m = this.machine;
    const far = (c: ActivatorCandidate) => this.outOfReach(c.pos, this.plannerHolds);
    // Its own layer, where that is off, is one key more, and so are any modifiers.
    const reach = (c: ActivatorCandidate) =>
      this.compiled.positions[c.pos].members.length * (c.taps ?? 1) +
      (m.isLayerActive(c.viaLayer) ? 0 : 1) +
      (c.requiredMods?.length ? 1 : 0);
    const passes = (b: ActivatorCandidate, a: ActivatorCandidate) =>
      b.kind === a.kind &&
      m.isLayerActive(b.viaLayer) &&
      !b.requiredMods?.length &&
      !far(b) &&
      (far(a) || (a.combo !== undefined && reach(b) < reach(a)));
    const out = [...ways];
    // Each way moved up is nearer than the one it passes, or of fewer keys, so this ends.
    for (let i = 0; i < out.length; ) {
      const j = out.findIndex((b, at) => at > i && passes(b, out[i]));
      if (j < 0) i++;
      else out.splice(i, 0, ...out.splice(j, 1));
    }
    return out;
  }

  /**
   * A layer no key brings on, only others on together, as Extras comes on while Numbers and Symbols
   * are both held: the condition's layers are brought on one after another, in the order it names
   * them first, so the last is reached from the one before when it can be, as Symbols is from
   * Numbers. The condition is a set, not a sequence, so where that order cannot be pressed, the
   * others are tried, one layer at a time: an order is given up as soon as a layer in it fails.
   */
  private activateWhen(
    target: number,
    events: KeyEvent[],
    depth: number,
    next: NextPress,
  ): boolean {
    // Two layers that each come on only with the other are never reached.
    if (this.conditionsOpen.has(target)) return false;
    this.conditionsOpen.add(target);
    try {
      const layerIndex = this.compiled.layerIndex;
      for (const cond of this.compiled.layout.conditionalLayers ?? []) {
        if (layerIndex.get(cond.then) !== target) continue;
        const ifs = cond.if.map((id) => layerIndex.get(id) ?? -1);
        // A document names no more than `MAX_CONDITION_LAYERS`, none of them conditional, so its
        // conditions are tried in every order. A layout written in code is not checked: a condition
        // there naming more, or met on the way to another's, is tried in its own order only, so the
        // tries add up along a chain of them rather than multiply.
        const any = ifs.length <= MAX_CONDITION_LAYERS && this.conditionsOpen.size === 1;
        if (this.activateEach(ifs, [], target, events, depth, next, any)) return true;
      }
      return false;
    } finally {
      this.conditionsOpen.delete(target);
    }
  }

  /**
   * Brings `layers` on in some order that leaves `target` on, or leaves the board as it was: any
   * order, or with `any` false only the one given. An order is given up as soon as a layer brought on
   * turns one before it off.
   */
  private activateEach(
    layers: number[],
    on: number[],
    target: number,
    events: KeyEvent[],
    depth: number,
    next: NextPress,
    any: boolean,
  ): boolean {
    const m = this.machine;
    if (layers.length === 0) return m.isLayerActive(target);
    for (let i = 0; i < (any ? layers.length : 1); i++) {
      const snap = m.state.snapshot();
      const startLen = events.length;
      const holdsBefore = new Set(this.plannerHolds);
      const rest = [...layers.slice(0, i), ...layers.slice(i + 1)];
      const now = [...on, layers[i]];
      // At the same depth: each layer is reached as it would be on its own, the condition taking
      // none of the route's steps.
      if (
        this.activate(layers[i], events, depth, next) &&
        now.every((li) => m.isLayerActive(li)) &&
        this.activateEach(rest, now, target, events, depth, next, any)
      )
        return true;
      m.state.restore(snap);
      m.recomputeMask();
      events.length = startLen;
      this.plannerHolds.clear();
      for (const p of holdsBefore) this.plannerHolds.add(p);
    }
    return false;
  }

  /**
   * The other keys that could have made a layer tap: each is pressed from where the board was just
   * before it, and stands in if it is the same kind of tap, types nothing, and leaves the board
   * exactly where the planner's key left it. One held down, or the other thumb of a hand whose thumb
   * holds one, cannot. Which of them the word presses is chosen when it ends.
   */
  private offerStandIns(
    tapped: KeyEvent,
    kind: BindingKind,
    peers: ActivatorCandidate[],
    beforeTap: Snapshot,
    top: number,
  ): void {
    const m = this.machine;
    const afterTap = m.state.snapshot();
    const down = this.keysDown();
    const found: KeyEvent[] = [];
    for (const peer of peers) {
      if (peer.from !== undefined && peer.from !== top) continue;
      if (this.outOfReach(peer.pos, down)) continue;
      m.state.restore(beforeTap);
      m.recomputeMask();
      const r = m.resolve(peer.pos);
      if (r.layer !== peer.viaLayer) continue;
      if (peelBinding(m, r.binding, 'tap').kind !== kind) continue;
      const evs = m.perform({ type: 'tap', pos: peer.pos });
      if (evs.length === 1 && evs[0].symbols === '' && m.state.matches(afterTap))
        found.push(evs[0]);
    }
    m.state.restore(afterTap);
    m.recomputeMask();
    if (found.length) this.standIns.set(tapped, found);
  }

  /**
   * Where a layer key held keeps the planner's key for a tap out of reach, the first that can stand in
   * for it makes the tap: it leaves the board the same.
   */
  private tapWithinReach(tapped: KeyEvent, events: KeyEvent[]): void {
    const [other, ...rest] = this.standIns.get(tapped) ?? [];
    if (!other) return;
    // One held for a modifier is chosen anew instead (`modAvoid`).
    const { held } = this.machine.state;
    const forLayers = [...this.plannerHolds].filter((key) => !held.get(key)?.mod);
    if (!this.outOfReach(tapped.pos, new Set(forLayers))) return;
    events[events.lastIndexOf(tapped)] = other;
    this.standIns.delete(tapped);
    if (rest.length > 0) this.standIns.set(other, rest);
  }

  /**
   * Hold one modifier of each choice not already held: the shift key, or a key that holds one,
   * never one of the keys `pressed` for the symbol itself or one the way pressed while it was held
   * (`modAvoid`), nor a thumb of a hand whose thumb presses one of them; a thumb first, then a
   * finger on the other hand from the keys it is held for (`heldFor`). A choice of more than one
   * starts from the modifier this try of the way gives it (`modStarts`).
   */
  private ensureMods(
    choices: readonly ModChoice[],
    events: KeyEvent[],
    holdsOut: number[],
    pressed: ReadonlySet<number> = NO_KEYS,
    heldFor: ReadonlySet<number> = pressed,
  ): boolean {
    const m = this.machine;
    for (const choice of choices) {
      if (choiceMet(choice, m.activeMods())) continue;
      // Either Shift is one choice: `holdMod` finds the keys of both.
      const several = choice.length > 1 && !choice.every(isShiftMod);
      const at = this.modPicks.length;
      let took = choice.length;
      for (let i = several ? (this.modStarts[at] ?? 0) : 0; i < choice.length; i++) {
        // A press that holds another modifier, as a shift key holding the other shift, is taken
        // back before the next one is tried.
        const snap = m.state.snapshot();
        const eventsAt = events.length;
        const holdsAt = holdsOut.length;
        if (
          this.holdMod(choice[i], events, holdsOut, pressed, heldFor, choice) &&
          choiceMet(choice, m.activeMods())
        ) {
          took = i;
          break;
        }
        m.state.restore(snap);
        m.recomputeMask();
        events.length = eventsAt;
        holdsOut.length = holdsAt;
      }
      if (several) this.modPicks.push({ took, of: choice.length });
      if (took === choice.length) return false;
    }
    return true;
  }

  /**
   * After a way failed: the choice nearest its failure that has another modifier left takes the
   * next one, the choices before it what they took, and those after it start over. False when no
   * choice has one left.
   */
  private nextModStarts(): boolean {
    const picks = this.modPicks;
    let k = picks.length - 1;
    while (k >= 0 && picks[k].took + 1 >= picks[k].of) k--;
    if (k < 0) return false;
    this.modStarts.length = 0;
    for (let j = 0; j < k; j++) this.modStarts.push(picks[j].took);
    this.modStarts.push(picks[k].took + 1);
    return true;
  }

  /**
   * Press a key that holds `mod`, none of the keys `pressed` for the symbol or avoided for the way,
   * a thumb first, then a finger on the other hand from the keys it is held for: false when there
   * is none, and then nothing was pressed. A thumb holding it cannot press another key, so no thumb
   * holds it whose hand has a thumb key among those.
   */
  private holdMod(
    mod: Mod,
    events: KeyEvent[],
    holdsOut: number[],
    pressed: ReadonlySet<number>,
    heldFor: ReadonlySet<number>,
    choice: ModChoice,
  ): boolean {
    const m = this.machine;
    const { keys, positions } = this.compiled;
    // Nor one out of reach, when a way is tried again by the keys within it (`byRoutes`).
    const free = (pos: number) =>
      !pressed.has(pos) &&
      !this.modAvoid.has(pos) &&
      !(this.reachOnly && this.outOfReach(pos, this.plannerHolds));
    const busy = new Set<string>();
    for (const pos of [...pressed, ...this.modAvoid]) if (keys[pos].thumb) busy.add(keys[pos].hand);
    const holdable = (pos: number) => free(pos) && !(keys[pos].thumb && busy.has(keys[pos].hand));
    const isShift = isShiftMod(mod);
    // A generic Shift accepts both sides; a side-specific mod morph need not.
    const eitherShift = isShift && choice.every(isShiftMod) && choice.length > 1;
    const sameMod = (other: Mod) => other === mod || (eitherShift && isShiftMod(other));
    const sk = this.compiled.shiftKey;
    // The presses that give the modifier, in the order below. Where Shift is a choice of the word,
    // every one is found, and the way takes the one `shiftPicks` says; otherwise the first. The
    // one-shot Shifts are one press, the first of them, and the others stand in for it, chosen
    // with the whole word as a layer key is (`offerShiftStandIns`).
    const at = isShift ? this.shiftAt++ : -1;
    const pick = isShift ? (this.shiftPicks[at] ?? 0) : 0;
    const want = isShift && this.shiftChoice ? Infinity : pick + 1;
    const found = this.modFound;
    const others = this.stickyOthers;
    found.length = 0;
    others.length = 0;
    const add = (type: 'tap' | 'hold', pos: number) => {
      for (const f of found) if (f.type === type && f.pos === pos) return;
      if (type === 'tap' && isShift && this.shiftChoice) {
        for (const f of found) {
          if (f.type !== 'tap') continue;
          if (this.fold) {
            const a = peelBinding(m, m.resolve(f.pos).binding, 'tap');
            const b = peelBinding(m, m.resolve(pos).binding, 'tap');
            if (a.kind !== 'sk' || b.kind !== 'sk' || a.mod !== b.mod) continue;
          }
          if (!others.includes(pos)) others.push(pos);
          return;
        }
      }
      found.push({ type, pos });
    };
    /** The shift key, if it does what `kind` says on this layer: tapped as a sticky Shift, or held. */
    const shiftKeyAs = (kind: 'sk' | 'hold') => {
      if (!sk || !(kind === 'hold' ? holdable(sk.key) : free(sk.key))) return;
      const r = m.resolve(sk.key);
      const peeled = peelBinding(m, r.binding, kind === 'hold' ? 'hold' : 'tap');
      if (
        kind === 'sk' &&
        ((peeled.kind === 'sk' && sameMod(peeled.mod)) ||
          (eitherShift && (peeled.kind === 'mod_morph' || peeled.kind === 'adaptive')))
      )
        add('tap', sk.key);
      else if (kind === 'hold' && peeled.kind === 'mod' && sameMod(peeled.mod)) add('hold', sk.key);
      // Else the shift key is no shift on this layer: another key, or a combo, may give it.
    };
    /**
     * Search active layers for a sticky or held modifier key, any modifier: a thumb first, as a
     * layout's shift key is one, then a finger on the other hand from the keys it is held for, as a
     * home row mod is held by the hand that is not typing. `sticky` and `held` say which of the two
     * ways it may be given; a key that taps it and holds it offers both.
     */
    const candidates = isShift ? this.shiftKeys : this.allKeys;
    const search = (sticky: boolean, held: boolean) => {
      const typing = new Set([...heldFor].map((pos) => positions[pos].hand));
      const pass = (pos: number) => (keys[pos].thumb ? 0 : typing.has(positions[pos].hand) ? 2 : 1);
      for (let at = 0; at < 3; at++) {
        for (const pos of candidates) {
          if (found.length >= want) return;
          if (!free(pos) || pass(pos) !== at) continue;
          const r = m.resolve(pos);
          const tapPeeled = peelBinding(m, r.binding, 'tap');
          if (sticky && tapPeeled.kind === 'sk' && sameMod(tapPeeled.mod)) add('tap', pos);
          if (found.length >= want) return;
          const holdPeeled = peelBinding(m, r.binding, 'hold');
          // A key that holds others with it would hold them for the capital too.
          if (
            held &&
            holdable(pos) &&
            holdPeeled.kind === 'mod' &&
            sameMod(holdPeeled.mod) &&
            !holdPeeled.also?.length
          )
            add('hold', pos);
        }
      }
      // Then a typing combo that taps a sticky modifier. A held chord is let go in the same action,
      // so a combo can give a modifier only as a one-shot.
      if (!sticky) return;
      for (const c of isShift ? this.shiftCombos : this.compiled.combos) {
        if (found.length >= want) return;
        if (c.role !== 'typing' || !m.comboAvailable(c.idx)) continue;
        const peeled = peelBinding(m, c.binding, 'tap');
        if (peeled.kind === 'sk' && sameMod(peeled.mod))
          found.push({ type: 'chord', combo: c.idx });
      }
    };
    // A layout that declared how a capital is typed takes the first way that is on and that some
    // key gives, in its order: the shift key, and then every other key, that give it that way.
    // Otherwise the shift key's kind goes first, and then any key.
    const declared = isShift ? this.compiled.shiftWays : null;
    if (declared) {
      for (const way of declared) {
        shiftKeyAs(way);
        search(way === 'sk', way === 'hold');
        if (found.length > 0) break;
      }
    } else {
      if (isShift && sk) shiftKeyAs(sk.kind);
      search(true, true);
    }
    if (isShift) this.shiftsFound[at] = Math.max(this.shiftsFound[at] ?? 0, found.length);
    const press = found[pick];
    if (press === undefined) return false;
    if (press.type === 'chord') events.push(...m.perform({ type: 'chord', combo: press.combo }));
    else if (press.type === 'tap') {
      const before = others.length ? m.state.snapshot() : null;
      const evs = m.perform({ type: 'tap', pos: press.pos });
      events.push(...evs);
      if (before && evs.length === 1) {
        this.offerShiftStandIns(evs[0], [...others], before);
        this.tapWithinReach(evs[0], events);
      }
    } else {
      events.push(...m.perform({ type: 'hold_press', pos: press.pos }));
      holdsOut.push(press.pos);
    }
    return true;
  }

  /**
   * The other keys that tap a one-shot Shift where the planner tapped one: each is tapped from
   * where the board was just before, and stands in if it types nothing and leaves the board where
   * the planner's key left it, either Shift standing for the other. One out of reach of what is held
   * down cannot. Which of them the word presses is chosen when it ends, as for a layer tap.
   */
  private offerShiftStandIns(tapped: KeyEvent, others: number[], before: Snapshot): void {
    const m = this.machine;
    const after = m.state.snapshot();
    const down = this.keysDown();
    const found: KeyEvent[] = [];
    for (const pos of others) {
      if (this.outOfReach(pos, down)) continue;
      m.state.restore(before);
      m.recomputeMask();
      const evs = m.perform({ type: 'tap', pos });
      if (evs.length !== 1 || evs[0].symbols !== '') continue;
      const sticky = m.state.stickyMods;
      if (!this.fold && sticky.length === after.stickyMods.length)
        sticky.forEach((s, i) => {
          const planned = after.stickyMods[i].mod;
          if (s.mod !== planned && isShiftMod(s.mod) && isShiftMod(planned))
            sticky[i] = { ...s, mod: planned };
        });
      if (m.state.matches(after)) found.push(evs[0]);
    }
    m.state.restore(after);
    m.recomputeMask();
    if (found.length) this.standIns.set(tapped, found);
  }

  /**
   * A combo fires only when the highest active layer is in its layer list, so activate one of those
   * layers first when needed (ZMK filters combo candidates against the single highest active layer).
   */
  private ensureComboAvailable(comboIdx: number, events: KeyEvent[]): boolean {
    const m = this.machine;
    if (m.comboAvailable(comboIdx)) return true;
    const combo = this.compiled.combos[comboIdx];
    const mask = combo?.layerMask;
    if (mask === null || mask === undefined) return false;
    const top = m.highestActiveLayer();
    for (let li = top + 1; li < this.compiled.layers.length; li++) {
      if ((mask & (1 << li)) === 0) continue;
      if (this.activate(li, events, 0, { pos: combo.pos, layer: li }) && m.comboAvailable(comboIdx))
        return true;
    }
    return false;
  }

  /**
   * Type the token this way, or null. A modifier held for a choice can still be on for a press
   * after the one it was held for, and spoil it, as a sticky Shift held for a layer key shifts the
   * letter on that layer: then the way is tried again with the choice's next modifier. A modifier
   * held on a key the way then presses, as the Shift key that also taps for the capital's layer, is
   * held elsewhere when it is tried again, with the same modifiers. The two retries together are
   * bounded; a way that needs neither is tried once. A Repeat key's way is tried only where its layer
   * is reached directly (`directOnly`); a Repeat behind a third layer is no way to type.
   */
  private tryProducer(p: Producer, token: string): KeyEvent[] | null {
    return this.inReach(this.wayOf(p, token));
  }

  /** How a producer types the token from where the board is. */
  private wayOf(p: Producer, token: string): () => KeyEvent[] | null {
    return () => {
      const wasDirect = this.directOnly;
      this.directOnly = this.repeatSet.has(p);
      try {
        return this.withMods(() => this.tryProducerOnce(p, token));
      } finally {
        this.directOnly = wasDirect;
      }
    };
  }

  /**
   * Try a way from where the board is with each key that may give a Shift it asks for, where `shifts`
   * says that is a choice, handing `found` each that works while the board is as it leaves it. The
   * ways are pressed as they come; only where none works so, and one pressed a key out of reach of a
   * layer key held, by the keys within reach (`withinReach`).
   */
  private eachWay(
    way: () => KeyEvent[] | null,
    shifts: boolean,
    found: (events: KeyEvent[]) => void,
  ): void {
    const start = this.machine.state.snapshot();
    const holds = [...this.plannerHolds];
    const each = (press: () => KeyEvent[] | null): boolean => {
      let any = false;
      this.shiftPicks.length = 0;
      this.shiftsFound.length = 0;
      for (let tries = 1; ; tries++) {
        const events = press();
        if (events) {
          any = true;
          found(events);
        }
        this.putBack(start, holds);
        if (!shifts || tries === SHIFT_TRIES || !this.nextShiftPicks()) break;
      }
      this.shiftPicks.length = 0;
      return any;
    };
    this.tooFar = null;
    this.rerouted = false;
    if (!each(way) && this.tooFar !== null) each(() => this.inReach(way));
  }

  /** Try a way as it comes, and where it presses a key out of reach, by the keys within it. */
  private inReach(way: () => KeyEvent[] | null): KeyEvent[] | null {
    this.tooFar = null;
    this.rerouted = false;
    const events = way();
    if (events || this.tooFar === null) return events;
    const other = this.withinReach(way, this.tooFar);
    this.rerouted = other !== null;
    return other;
  }

  /**
   * Try a way by the keys within reach of the layer keys held, one of its own, `tooFar`, being out of
   * it: a thumb that holds a layer presses nothing else. It is tried with what is held left down, and
   * with what is in that key's way let go first, which is no press, and the fewer presses win. Null,
   * with the board as it was, when neither types it: it counts as one nobody can press.
   */
  private withinReach(way: () => KeyEvent[] | null, tooFar: number): KeyEvent[] | null {
    const start = this.machine.state.snapshot();
    const holds = [...this.plannerHolds];
    const inTheWay = this.inTheWayOf(tooFar);
    let best: { events: KeyEvent[]; state: Snapshot; holds: number[] } | null = null;
    for (const letGo of inTheWay.length > 0 ? [[], inTheWay] : [[]]) {
      const events = this.byRoutes(way, letGo);
      if (events && (!best || this.keysPressed(events) < this.keysPressed(best.events)))
        best = {
          events,
          state: this.machine.state.snapshot(),
          holds: [...this.plannerHolds],
        };
      this.putBack(start, holds);
    }
    if (best) this.putBack(best.state, best.holds);
    return best?.events ?? null;
  }

  /**
   * Try a way by one route to its layers after another, these layer keys let go first, until one
   * presses only keys within reach. A layer key it holds itself can be in its way too, and comes up
   * as soon as it is (`leadsTo`).
   */
  private byRoutes(way: () => KeyEvent[] | null, letGo: readonly number[]): KeyEvent[] | null {
    const start = this.machine.state.snapshot();
    const holds = [...this.plannerHolds];
    this.reachOnly = true;
    try {
      for (let route = 0; route < ROUTE_TRIES; route++) {
        const before = this.releaseHolds(letGo);
        this.routesToSkip = route;
        const events = way();
        if (events) return [...before, ...events];
        this.putBack(start, holds);
        // It came to fewer routes than it was to skip: none is left.
        if (this.routesToSkip > 0) break;
      }
      return null;
    } finally {
      this.reachOnly = false;
      this.routesToSkip = 0;
    }
  }

  /**
   * Whether a layer just brought on serves the next press, letting go of what is in its way: the
   * layer keys that keep its key out of reach, then those that hold a layer over it. A layer that
   * goes off with them does not. Only once a way is tried again (`byRoutes`); otherwise it is let be.
   */
  private leadsTo(next: NextPress, on: number, events: KeyEvent[]): boolean {
    if (!this.reachOnly) return true;
    const m = this.machine;
    // A combo is on no key of a layer: whether it fires there is asked where it is pressed.
    const elsewhere = next.layer !== on || next.pos >= this.compiled.keys.length;
    const serves = () =>
      m.isLayerActive(on) &&
      !this.outOfReach(next.pos, this.plannerHolds) &&
      (elsewhere || m.resolve(next.pos).layer === on);
    if (!serves()) events.push(...this.releaseHolds(this.inTheWayOf(next.pos)));
    for (let over = this.holdingLayerOf(next.pos); !serves() && over.length > 0; ) {
      events.push(...this.releaseHolds(over));
      over = this.holdingLayerOf(next.pos);
    }
    if (!serves()) return false;
    if (this.routesToSkip === 0) return true;
    this.routesToSkip--;
    return false;
  }

  /** Try a way again with other modifiers until it works or none is left (`tryProducer`). */
  private withMods(way: () => KeyEvent[] | null): KeyEvent[] | null {
    this.modStarts.length = 0;
    this.modAvoid.clear();
    for (let tries = 1; ; tries++) {
      this.modPicks.length = 0;
      this.shiftAt = 0;
      const avoided = this.modAvoid.size;
      const events = way();
      if (events || tries === MOD_TRIES) return events;
      if (this.modAvoid.size === avoided && !this.nextModStarts()) return null;
    }
  }

  /** The keys a way of typing presses from step `from` to `to`: each step's, a chord's own. */
  private keysOf(p: Producer, from: number, to = p.steps.length): ReadonlySet<number> {
    const out = new Set<number>();
    for (const step of p.steps.slice(from, to)) {
      if (step.combo === undefined) out.add(step.pos);
      else for (const pos of this.compiled.combos[step.combo].keys) out.add(pos);
    }
    return out;
  }

  /**
   * The keys these presses pressed while a modifier was held on them, or on another thumb key of
   * their hand: a thumb holding a modifier presses nothing else.
   */
  private heldAndPressed(events: readonly KeyEvent[]): number[] {
    const { positions } = this.compiled;
    const down = new Set<number>();
    const out: number[] = [];
    for (const e of events) {
      const members = positions[e.pos].members;
      if (e.kind === 'hold_release') {
        for (const k of members) down.delete(k);
        continue;
      }
      for (const k of members) if (this.keyOutOfReach(k, down)) out.push(k);
      if (e.kind === 'hold_press' && e.leafKind === 'mod') for (const k of members) down.add(k);
    }
    return out;
  }

  /**
   * Whether a key is pressed while a modifier is held on it, or on a thumb of its hand, which cannot
   * be: the way is then tried again with the modifier held elsewhere (`modAvoid`).
   */
  private modsClash(events: readonly KeyEvent[]): boolean {
    const clashes = this.heldAndPressed(events);
    for (const pos of clashes) this.modAvoid.add(pos);
    return clashes.length > 0;
  }

  private tryProducerOnce(p: Producer, token: string): KeyEvent[] | null {
    const m = this.machine;
    const snap = m.state.snapshot();
    const holdsBefore = [...this.plannerHolds];
    const events: KeyEvent[] = [];
    const modHolds: number[] = [];
    let ok = true;
    // A dead key's modifier belongs to the letter it accents: shift, then the letter.
    const modsAt = p.kind === 'deadkey' ? p.steps.length - 1 : 0;
    // A shifted accent: shift, then the dead key, and shift comes up again before the letter.
    const deadHolds: number[] = [];
    // Never a modifier on a key the way presses, and a finger's on the other hand from the keys it
    // is held for first: the accent's for the accent's modifier, the letter's for the letter's.
    const pressed = this.keysOf(p, 0);
    for (const [i, step] of p.steps.entries()) {
      // After the accent the hand lets go of any layer it held for it, then types the letter.
      if (ok && i === 1 && p.kind === 'deadkey') {
        if (this.plannerHolds.size > 0) events.push(...this.releaseHolds());
        for (const pos of deadHolds.splice(0))
          events.push(...m.perform({ type: 'hold_release', pos }));
      }
      if (ok && i === 0 && p.deadMods?.length)
        ok = this.ensureMods(p.deadMods, events, deadHolds, pressed, this.keysOf(p, 0, modsAt));
      if (ok && i === modsAt && p.mods?.length)
        ok = this.ensureMods(
          p.mods,
          events,
          modHolds,
          pressed,
          modsAt === 0 ? pressed : this.keysOf(p, modsAt),
        );
      if (!ok) break;
      if (step.mode === 'chord') {
        if (step.combo === undefined || !this.ensureComboAvailable(step.combo, events)) {
          ok = false;
          break;
        }
        events.push(
          ...m.perform({ type: 'chord', combo: step.combo, hold: step.held, taps: step.taps }),
        );
        continue;
      }
      let r = m.resolve(step.pos);
      if (!(r.layer === step.layer && r.binding === step.binding)) {
        if (
          step.layer === null ||
          !this.activate(step.layer, events, 0, { pos: step.pos, layer: step.layer })
        ) {
          ok = false;
          break;
        }
        r = m.resolve(step.pos);
        if (!(r.layer === step.layer && r.binding === step.binding)) {
          ok = false;
          break;
        }
      }
      if (step.mode === 'hold') {
        events.push(...m.perform({ type: 'hold_press', pos: step.pos }));
        events.push(...m.perform({ type: 'hold_release', pos: step.pos }));
      } else events.push(...m.perform({ type: 'tap', pos: step.pos, taps: step.taps }));
    }
    for (const pos of modHolds) events.push(...m.perform({ type: 'hold_release', pos }));
    if (ok) {
      const emitted = events.map((e) => e.symbols).join('');
      // The corpus was already normalized. A different physical output is not a match. Nor is a
      // way of the layout's own that typed by an assumed pair, as where its branch does not apply:
      // that is the second pass's, unless the user's typing path names it.
      ok = emitted === token && (this.assuming || !!p.assumed || !events.some((e) => e.byPair));
    }
    if (!ok || this.modsClash(events) || this.pressesOutOfReach(events, holdsBefore)) {
      m.state.restore(snap);
      m.recomputeMask();
      this.plannerHolds.clear();
      for (const pos of holdsBefore) this.plannerHolds.add(pos);
      return null;
    }
    // A combo's presses count as what its binding typed through, as a key's do.
    for (const e of events) if (e.producerKind === undefined) e.producerKind = p.via ?? p.kind;
    return events;
  }

  /** Let go of the layer keys held, or of these alone. */
  private releaseHolds(keys: Iterable<number> = [...this.plannerHolds]): KeyEvent[] {
    const out: KeyEvent[] = [];
    for (const pos of keys) {
      out.push(...this.machine.perform({ type: 'hold_release', pos }));
      this.plannerHolds.delete(pos);
    }
    return out;
  }

  /** The layer keys that hold the layer a key is pressed on now: none for a combo, on no one layer. */
  private holdingLayerOf(pos: number): number[] {
    if (pos >= this.compiled.keys.length) return [];
    const { layer } = this.machine.resolve(pos);
    const { held } = this.machine.state;
    return [...this.plannerHolds].filter((key) => held.get(key)?.layer === layer);
  }

  /** The layer keys held that keep a key out of reach. */
  private inTheWayOf(pos: number): number[] {
    return [...this.plannerHolds].filter((held) => this.outOfReach(pos, new Set([held])));
  }

  // -------------------------------------------------------- the word waiting

  /** Keep a token's presses with the word they belong to, noting the ones another key could make. */
  private addToWord(events: KeyEvent[]): void {
    for (const e of events) {
      this.word.push(e);
      if (e.kind === 'hold_release') continue;
      const others = this.standIns.get(e);
      if (others) {
        for (const o of others) o.producerKind = e.producerKind;
        this.slots.push({
          at: this.wordKeys.length,
          keys: [e.pos, ...others.map((o) => o.pos)],
          event: this.word.length - 1,
          options: [e, ...others],
        });
      }
      this.wordKeys.push(e.pos);
    }
    this.standIns.clear();
    // A run with no space in it still enters the tables as it goes.
    if (this.word.length >= WORD_LIMIT) this.commitWord();
  }

  /**
   * The word's presses enter the tables, each one another key could make on the key that makes the
   * word's fewest same-finger pairs, then the least effort (`chooseKeys`); a tie keeps the
   * planner's.
   */
  private commitWord(): void {
    if (this.word.length === 0) return;
    if (this.slots.length) {
      const { pick } = chooseKeys(this.measure, this.wordKeys, this.slots);
      this.slots.forEach((slot, j) => {
        this.word[slot.event] = slot.options[pick[j]];
      });
    }
    this.accumulator.commit(this.word, false);
    this.word.length = 0;
    this.wordKeys.length = 0;
    this.slots.length = 0;
  }

  /** The word ends, at a space or, `hard`, where a symbol nothing types breaks the text. */
  private wordBoundary(hard: boolean): void {
    // Before anything else: the word's own presses are what it ends on.
    this.commitWord();
    this.accumulator.boundary(hard);
  }

  // ------------------------------------------------------------------ driver

  /**
   * Candidate tokens starting at code-unit index `i`, longest first (multi-symbol producer strings,
   * then the single symbol). A token never crosses a space, but may end on one: a macro that types
   * `, ` types the comma and the word's space. Returns `[token, symbolCount, nextIndex]`, the space
   * among the symbols counted.
   */
  private tokenCandidates(stream: string, i: number): [string, number, number][] {
    const first = String.fromCodePoint(stream.codePointAt(i) as number);
    const out: [string, number, number][] = [];
    if (this.index.multiStarts.has(first)) {
      for (let len = this.index.maxLen; len >= 2; len--) {
        let s = '';
        let j = i;
        let bad = false;
        for (let k = 0; k < len; k++) {
          if (j >= stream.length) {
            bad = true;
            break;
          }
          const cp = stream.codePointAt(j) as number;
          const g = String.fromCodePoint(cp);
          // A space ends a token only after marks, as a macro's `, ` or `. `: a word typed with its
          // space is typed letter by letter, then the space bar.
          if (g === ' ' && (k === 0 || k < len - 1 || HAS_LETTER.test(s))) {
            bad = true;
            break;
          }
          s += g;
          j += g.length;
        }
        if (!bad && this.index.bySymbol.has(s)) out.push([s, len, j]);
      }
    }
    out.push([first, 1, i + first.length]);
    return out;
  }

  /**
   * Type one token the cheapest way the layout offers from where the typist is. A symbol whose
   * order was set by hand in Typing paths takes the first way that works, in that order.
   */
  private typeToken(token: string): boolean {
    this.standIns.clear();
    return this.typeFrom(
      token,
      (events) => this.addToWord([...this.letGo.splice(0), ...events]),
      (released) => this.letGo.push(...released),
    );
  }

  /**
   * Type the token from where the board is, handing its presses to `emit` as they are made: first
   * with what is held, then with it let go, then with what firmware lets expire gone. When nothing
   * types it, what was held stays let go: the releases come with what is typed, or go to `letGo`
   * when nothing is.
   */
  private typeFrom(
    token: string,
    emit: (events: KeyEvent[]) => void,
    letGo: (released: KeyEvent[]) => void = emit,
  ): boolean {
    const handSet = (this.userPaths.get(this.pathSymbol(token))?.length ?? 0) > 0;
    let tiers = this.candidatesFor(token);
    // With no way of its own here, a character a US pair types is left to the second pass, what is
    // held still down; and that pass does nothing for a character no pair gives.
    if (tiers.length === 0 && (this.assuming || this.assumedFor(token).length > 0)) return false;
    const released: KeyEvent[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const events = this.pick(tiers, token, handSet);
      if (events) {
        emit([...released, ...events]);
        return true;
      }
      if (this.plannerHolds.size === 0) break;
      released.push(...this.releaseHolds());
      tiers = this.candidatesFor(token);
    }
    // Try the pending sentence capital first, then the one-shot layers: firmware lets both
    // expire. A layer left armed by a macro can hide a perfectly reachable base letter behind
    // `none`. Waiting presses no key. Never discard held or toggled layers, or the adaptive
    // history, and restore a failed retry.
    for (const timeout of ['sentence', 'layers'] as const) {
      const state = this.machine.state;
      if (timeout === 'sentence' ? !state.sentencePending : state.oneShots.length === 0) continue;
      const before = state.snapshot();
      state.sentencePending = false;
      if (timeout === 'layers') state.oneShots = [];
      this.machine.recomputeMask();
      const events = this.pick(this.candidatesFor(token), token, handSet);
      if (events) {
        emit([...released, ...events]);
        return true;
      }
      state.restore(before);
      this.machine.recomputeMask();
    }
    letGo(released);
    return false;
  }

  /**
   * Type a token that a layer left on hides: turn the layer off, by whichever press does it, then
   * type the token from there. The layer is one a toggle or a switch left on, so nothing but a press
   * turns it off.
   */
  private typeLeaving(token: string): boolean {
    const way = this.leaveFor(token);
    if (!way) return false;
    this.putBack(way.state, way.holds);
    this.addToWord([...this.letGo.splice(0), ...way.events]);
    return true;
  }

  /**
   * The cheapest way to type the token by leaving layers left on, or null; the board stays where it
   * is. An armed one-shot layer may hide every way out, so where there is none they are looked for
   * again with it expired, as firmware lets it.
   */
  private leaveFor(token: string): Leaving | null {
    const { state } = this.machine;
    this.standIns.clear();
    if (this.waysOut.length === 0 || state.persistentMask === 1) return null;
    if (this.candidatesFor(token).every((tier) => tier.length === 0)) return null;
    const start = this.leavingBy([]);
    const asked = JSON.stringify([this.assuming, token, start.state, start.holds]);
    if (this.noWayOut.has(asked)) return null;
    let way = this.leaveFrom(start, token);
    if (!way && start.state.oneShots.length > 0) {
      this.putBack(start.state, start.holds);
      state.oneShots = [];
      this.machine.recomputeMask();
      way = this.leaveFrom(this.leavingBy([]), token);
    }
    this.putBack(start.state, start.holds);
    if (!way) this.noWayOut.add(asked);
    return way;
  }

  /**
   * The cheapest way to type the token by leaving layers from this board, or null. One layer is left
   * where that is enough, else one more, up to `LEAVE_DEPTH`, by the cheapest route to each set of
   * layers left on and never back to one already tried (`leavesBetter`).
   */
  private leaveFrom(start: Leaving, token: string): Leaving | null {
    const on = start.state.persistentMask;
    const seen = new Set([on]);
    let boards = [start];
    for (let left = 0; left < LEAVE_DEPTH && boards.length > 0; left++) {
      // The best that can be pressed as it comes, and the best that cannot: one weighed against the
      // other only once each is known, as `cheapest` does.
      let asItComes: Leaving | null = null;
      let rerouted: Leaving | null = null;
      const next = new Map<number, Leaving>();
      for (const from of boards) {
        for (const board of this.waysOut.flatMap((key) => this.leaveBy(key, from))) {
          const typed = this.typedAfter(token, board);
          if (typed?.rerouted) {
            if (!rerouted || this.leavesBetter(typed, rerouted, on)) rerouted = typed;
            continue;
          }
          if (typed) {
            if (!asItComes || this.leavesBetter(typed, asItComes, on)) asItComes = typed;
            continue;
          }
          const mask = board.state.persistentMask;
          const other = next.get(mask);
          if (!seen.has(mask) && (!other || this.leavesBetter(board, other, on)))
            next.set(mask, board);
        }
      }
      if (rerouted && (!asItComes || this.leavesBetter(rerouted, asItComes, on))) return rerouted;
      if (asItComes) return asItComes;
      for (const mask of next.keys()) seen.add(mask);
      boards = [...next.values()];
    }
    return null;
  }

  /**
   * Press a key or a combo, from this board, to turn a layer left on off: with the layer keys that are
   * held, then with them let go, as a layer they hold may hide it. The boards that leaves, one for
   * each key that may give the Shift it asks for (`cheapest`); none when it turns none off.
   */
  private leaveBy(key: ActivatorCandidate, from: Leaving): Leaving[] {
    const shifts =
      this.shiftChoice &&
      ((key.requiredMods?.some(asksForShift) ?? false) ||
        (this.fold && this.shiftActivation && key.viaLayer !== 0));
    const boards: Leaving[] = [];
    for (const letGo of from.holds.length > 0 ? [false, true] : [false]) {
      this.putBack(from.state, from.holds);
      const before = letGo ? [...from.events, ...this.releaseHolds()] : from.events;
      const way = () => this.withMods(() => this.turnOff(key));
      this.eachWay(way, shifts, (pressed) => {
        const events = [...before, ...pressed];
        boards.push(this.leavingBy(events, from.rerouted || this.rerouted));
      });
      if (boards.length > 0) break;
    }
    return boards;
  }

  /**
   * Press a key or a combo where the board is: its presses, or null, with the board as it was, when no
   * layer left on goes off.
   */
  private turnOff(key: ActivatorCandidate): KeyEvent[] | null {
    const m = this.machine;
    if (key.from !== undefined && key.from !== m.highestActiveLayer()) return null;
    const start = m.state.snapshot();
    const holds = [...this.plannerHolds];
    const events: KeyEvent[] = [];
    const modHolds: number[] = [];
    if (this.pressLayerKey(key, events, modHolds, 0)) {
      for (const pos of modHolds) events.push(...m.perform({ type: 'hold_release', pos }));
      const off = start.persistentMask & ~m.state.persistentMask;
      if (off !== 0 && !this.modsClash(events) && !this.pressesOutOfReach(events, holds))
        return events;
    }
    this.putBack(start, holds);
    return null;
  }

  /** Type the token from the board that leaving a layer left, its presses part of the word it is in. */
  private typedAfter(token: string, left: Leaving): Leaving | null {
    this.putBack(left.state, left.holds);
    const events = [...left.events];
    const n = this.wordKeys.length;
    for (const e of events) if (e.kind !== 'hold_release') this.wordKeys.push(e.pos);
    const typed = this.typeFrom(token, (more) => events.push(...more));
    this.wordKeys.length = n;
    return typed ? this.leavingBy(events, left.rerouted || this.rerouted) : null;
  }

  /** These presses, what they cost the word, and the board as they left it: where it is now. */
  private leavingBy(events: KeyEvent[], rerouted = false): Leaving {
    return {
      events,
      presses: this.keysPressed(events),
      rerouted,
      cost: this.wordCostWith(events),
      state: this.machine.state.snapshot(),
      holds: [...this.plannerHolds],
    };
  }

  /**
   * Whether one way of leaving layers is better than another, `on` being the layers left on before:
   * one that turns on no other layer, which would have to be left in its turn and may have no way
   * out; then, as in `cheapest`, the fewest physical keys, the fewest layer keys left held, and what
   * the word costs. One that cannot be pressed as it comes is better than one that can only by fewer
   * presses, and never by turning on another layer.
   */
  private leavesBetter(a: Leaving, b: Leaving, on: number): boolean {
    const [x, y] = [a, b].map((way) => (way.state.persistentMask & ~on) !== 0);
    if (a.rerouted && !b.rerouted) return a.presses < b.presses && (!x || y);
    if (b.rerouted && !a.rerouted) return !this.leavesBetter(b, a, on);
    if (x !== y) return y;
    if (a.presses !== b.presses) return a.presses < b.presses;
    if (a.holds.length !== b.holds.length) return a.holds.length < b.holds.length;
    return compareCost(a.cost, b.cost) < 0;
  }

  /** Put the board where a snapshot has it, with these keys held by the planner. */
  private putBack(state: Snapshot, holds: readonly number[]): void {
    this.machine.state.restore(state);
    this.machine.recomputeMask();
    this.plannerHolds.clear();
    for (const pos of holds) this.plannerHolds.add(pos);
  }

  /** How many physical keys these presses press, each key of a chord counted. */
  private keysPressed(events: readonly KeyEvent[]): number {
    let presses = 0;
    for (const e of events)
      if (e.kind !== 'hold_release') presses += this.compiled.positions[e.pos].members.length;
    return presses;
  }

  /**
   * Type the token by the first tier of ways that works: in a symbol's own order when it has one,
   * else the cheapest way of the tier.
   */
  private pick(tiers: Producer[][], token: string, handSet: boolean): KeyEvent[] | null {
    for (const tier of tiers) {
      const events = handSet ? this.firstThatWorks(tier, token) : this.cheapest(tier, token);
      if (events) return events;
    }
    return null;
  }

  /** The symbol a token's typing path is kept under, as `candidatesFor` looks it up. */
  private pathSymbol(token: string): string {
    if (this.fold) return token;
    const lower = token.toLowerCase();
    return lower !== token ? lower : token;
  }

  private firstThatWorks(cands: Producer[], token: string): KeyEvent[] | null {
    for (const p of cands) {
      const events = this.asksShift(p) ? this.cheapest([p], token) : this.tryProducer(p, token);
      if (events) return events;
    }
    return null;
  }

  /**
   * The next choice of the presses that give Shift: the last time the way asked for Shift that has
   * another press left takes it, the times before it what they took, and those after it start over.
   * False when none has one left.
   */
  private nextShiftPicks(): boolean {
    const picks = this.shiftPicks;
    const found = this.shiftsFound;
    let k = found.length - 1;
    while (k >= 0 && (picks[k] ?? 0) + 1 >= found[k]) k--;
    if (k < 0) return false;
    for (let j = 0; j < k; j++) picks[j] ??= 0;
    picks[k] = (picks[k] ?? 0) + 1;
    picks.length = k + 1;
    found.length = k + 1;
    return true;
  }

  /** Whether the key this way takes Shift from is a choice of the word (`shiftChoice`). */
  private asksShift(p: Producer): boolean {
    if (!this.shiftChoice) return false;
    return (
      (p.mods?.some(asksForShift) ?? false) ||
      (p.deadMods?.some(asksForShift) ?? false) ||
      (this.fold && this.shiftActivation && p.steps.some((step) => step.layer !== 0))
    );
  }

  /**
   * Every way to type the token, each tried from the same state: the fewest presses win, tapping the
   * key that just typed the same character again counting as three (`REPEATED_TAP_EXTRA`); then the
   * way that leaves fewer layer keys held, since a held key still has to come up, and holding it
   * through what follows can change that (releasing it ends the one-shot shift a sentence armed);
   * then the way that makes the word so far the fewest same-finger bigrams, then skipgrams, then
   * the least effort (`wordCostWith`); then the candidates' own order. Those measures are fixed —
   * the default effort grid, not the rule set's — so what is typed never depends on the rules it
   * is scored by. A way that asks for Shift, where more than one key gives it, is a way for each of
   * them, in `holdMod`'s order: Shift is part of the word, held or one-shot. One that cannot be
   * pressed as it comes, a key of it being out of reach (`withinReach`), takes the place only of a
   * way of single keys, and only by fewer presses.
   *
   * Where a chord is among the ways, each key of it is a press, so a key of its own beats a combo
   * that is redundant. Such a way takes the place of what a chord would have typed only if it leaves
   * the board no worse: no key pressed that cannot be, no layer left on that the chord leaves off
   * or another one, no key left held that the chord does not hold. Otherwise the chord stays the
   * way, as it was before the keys counted, since a layer left on or a key held can hide or block
   * what comes next, and a layer left on takes a press to turn off.
   */
  private cheapest(cands: Producer[], token: string): KeyEvent[] | null {
    if (cands.length === 0 || (cands.length === 1 && !this.asksShift(cands[0])))
      return this.firstThatWorks(cands, token);
    const m = this.machine;
    const start = m.state.snapshot();
    const holds = [...this.plannerHolds];
    const restore = (state: typeof start, held: number[]) => {
      m.state.restore(state);
      m.recomputeMask();
      this.plannerHolds.clear();
      for (const pos of held) this.plannerHolds.add(pos);
    };
    // A key tapped again weighs more only where a Repeat key is a way that works: with none, or with
    // repeat use off, the letter is typed as it was.
    let weigh = false;
    if (this.repeatsLast(token)) {
      for (const p of cands) {
        if (!this.repeatSet.has(p)) continue;
        const worked = this.tryProducer(p, token) !== null;
        restore(start, holds);
        if (worked) {
          weigh = true;
          break;
        }
      }
    }
    type Way = {
      events: KeyEvent[];
      /** Keys pressed, each key of a chord counted. */
      presses: number;
      /** Presses, a chord one: how the ways were compared before a chord's keys counted. */
      eventPresses: number;
      chord: boolean;
      /** A typing combo types it whole: the way it came first before the keys counted. */
      viaCombo: boolean;
      /** Whether it could not be pressed as it came, a key of it being out of reach. */
      rerouted: boolean;
      /** The layer keys it leaves held. */
      held: number;
      /** Worked out only when another way ties with it in presses and held keys. */
      cost: PressCost | null;
      state: typeof start;
      holds: number[];
    };
    const beats = (a: Way, b: Way, keys: boolean): boolean => {
      const [x, y] = keys ? [a.presses, b.presses] : [a.eventPresses, b.eventPresses];
      if (x !== y) return x < y;
      if (a.held !== b.held) return a.held < b.held;
      a.cost ??= this.wordCostWith(a.events);
      b.cost ??= this.wordCostWith(b.events);
      return compareCost(a.cost, b.cost) < 0;
    };
    const ways: Way[] = [];
    for (const p of cands) {
      this.eachWay(this.wayOf(p, token), this.asksShift(p), (events) => {
        let presses = 0;
        let eventPresses = 0;
        let before = this.wordKeys.length > 0 ? this.wordKeys[this.wordKeys.length - 1] : -1;
        for (const e of events) {
          if (e.kind === 'hold_release') continue;
          const again = weigh && e.pos === before ? REPEATED_TAP_EXTRA : 0;
          presses += this.compiled.positions[e.pos].members.length + again;
          eventPresses += 1 + again;
          before = e.pos;
        }
        ways.push({
          events,
          presses,
          eventPresses,
          chord: events.some((e) => e.kind === 'chord'),
          viaCombo: pressesCombo(p),
          rerouted: this.rerouted,
          held: this.plannerHolds.size,
          cost: null,
          state: m.state.snapshot(),
          holds: [...this.plannerHolds],
        });
      });
    }
    if (ways.length === 0) return null;
    const choose = (from: Way[]): Way => {
      // The way before the keys of a chord counted: a typing combo first, else the fewest presses.
      const combos = from.filter((w) => w.viaCombo);
      const pool = combos.length > 0 ? combos : from;
      let taken = pool[0];
      for (const w of pool) if (beats(w, taken, false)) taken = w;
      if (!from.some((w) => w.chord)) return taken;
      const before = taken;
      const same = (a: typeof start, b: typeof start) =>
        a.persistentMask === b.persistentMask && a.locks === b.locks;
      const safe = (w: Way) =>
        (same(w.state, start) || same(w.state, before.state)) &&
        w.holds.every((pos) => before.holds.includes(pos));
      for (const w of from) if (w !== taken && safe(w) && beats(w, taken, true)) taken = w;
      return taken;
    };
    // Of the ways that can be pressed as they come, where there are any. One that cannot takes the
    // place of a way of single keys, and only by fewer presses.
    const asTheyCome = ways.filter((w) => !w.rerouted);
    let taken = choose(asTheyCome.length > 0 ? asTheyCome : ways);
    if (asTheyCome.length > 0 && asTheyCome.length < ways.length && !taken.chord) {
      const other = choose(ways.filter((w) => w.rerouted));
      if (other.presses < taken.presses) taken = other;
    }
    restore(taken.state, taken.holds);
    this.rerouted = taken.rerouted;
    return taken.events;
  }

  /**
   * The keys held down now, for a layer or for a modifier. The machine forgets a layer key that a
   * switch to another layer overrode, though the planner still holds it.
   */
  private keysDown(): ReadonlySet<number> {
    return new Set([...this.plannerHolds, ...this.machine.state.held.keys()]);
  }

  /** Whether a key cannot be pressed now: it is held, or it and a held key are one hand's thumbs. */
  private keyOutOfReach(k: number, held: ReadonlySet<number>): boolean {
    const { keys } = this.compiled;
    if (held.has(k)) return true;
    const { thumb, hand } = keys[k];
    return thumb && [...held].some((h) => keys[h].thumb && keys[h].hand === hand);
  }

  /** Whether a key, or a chord with one such key, is out of reach of what is held down. */
  private outOfReach(pos: number, held: ReadonlySet<number>): boolean {
    return this.compiled.positions[pos].members.some((k) => this.keyOutOfReach(k, held));
  }

  /**
   * Whether a way presses a key out of reach of what is held down when it comes to it, which is noted
   * for the way to be tried again (`tooFar`).
   */
  private pressesOutOfReach(events: readonly KeyEvent[], held: readonly number[]): boolean {
    if (held.length === 0 && !events.some((e) => e.kind === 'hold_press')) return false;
    const down = new Set(held);
    for (const e of events) {
      if (e.kind === 'hold_release') down.delete(e.pos);
      else if (this.outOfReach(e.pos, down)) {
        this.tooFar = e.pos;
        return true;
      } else if (e.kind === 'hold_press') down.add(e.pos);
    }
    return false;
  }

  /**
   * What the word typed so far costs with these presses after it: its same-finger bigrams, then
   * skipgrams, then effort. A layer tap another key could make, the word's own or one of these,
   * counts on whichever key costs least — as the word will be committed.
   */
  private wordCostWith(events: KeyEvent[]): PressCost {
    const n = this.wordKeys.length;
    const extra: Choosable[] = [];
    for (const e of events) {
      if (e.kind === 'hold_release') continue;
      const others = this.standIns.get(e);
      if (others)
        extra.push({ at: this.wordKeys.length, keys: [e.pos, ...others.map((o) => o.pos)] });
      this.wordKeys.push(e.pos);
    }
    const { cost } = chooseKeys(
      this.measure,
      this.wordKeys,
      extra.length ? [...this.slots, ...extra] : this.slots,
    );
    this.wordKeys.length = n;
    return cost;
  }

  /**
   * Whether a token that ends on a space, a macro's `, `, is typed in one press rather than its mark
   * and then the space bar: by the fewest physical keys pressed, as any way of typing is chosen, the
   * press that types both winning a tie. Each is tried from where the board is, or by leaving a
   * layer left on, and the board is left there.
   */
  private together(token: string, leaving: boolean): boolean {
    const keys = (t: string) =>
      leaving ? (this.leaveFor(t)?.presses ?? null) : this.pressesFor(t);
    const both = keys(token);
    if (both === null) return false;
    const apart = keys(token.slice(0, -1));
    return apart === null || both <= apart + 1;
  }

  /**
   * How many physical keys the cheapest way of typing the token presses from here, or null: each key
   * of a chord counts, as in `cheapest`, though the press log records the chord as one event.
   */
  private pressesFor(token: string): number | null {
    const m = this.machine;
    const start = m.state.snapshot();
    const holds = [...this.plannerHolds];
    const handSet = (this.userPaths.get(this.pathSymbol(token))?.length ?? 0) > 0;
    const events = this.pick(this.candidatesFor(token), token, handSet);
    this.putBack(start, holds);
    this.standIns.clear();
    return events && this.keysPressed(events);
  }

  /** Always typed right after `wordBoundary`, so no word is waiting and the space commits at once. */
  private typeSpace(): void {
    const m = this.machine;
    const spaceKey = this.compiled.spaceKey;
    // The thumb that types it lets go of a layer first.
    this.accumulator.commit(this.releaseHolds(this.inTheWayOf(spaceKey)), false);
    const snap = m.state.snapshot();
    let events = m.perform({ type: 'tap', pos: spaceKey });
    if (events.map((e) => e.symbols).join('') !== ' ') {
      m.state.restore(snap);
      m.recomputeMask();
      // Try releasing planner holds first, then fall back to a raw press (counts as space anyway).
      const rel = this.releaseHolds();
      this.accumulator.commit(rel, false);
      events = m.perform({ type: 'tap', pos: spaceKey });
      for (const e of events) {
        if (e.symbols === ' ') continue;
        e.symbols = ' ';
        e.keyKind = 'space';
        e.label = '␣';
      }
    }
    for (const e of events) if (e.symbols === ' ') e.keyKind = 'space';
    this.accumulator.commit(events, true);
  }

  /**
   * Type the first of the tokens that can be typed, from where the board is or, with `leaving`, by
   * leaving a layer left on: how many symbols it was and where the text goes on, or null.
   */
  private typeFirst(
    candidates: readonly [string, number, number][],
    leaving: boolean,
  ): { symbols: number; next: number } | null {
    for (const [token, len, next] of candidates) {
      // A token that ends on a space types the word's space with its mark, when that is cheaper.
      const spaced = len > 1 && token.endsWith(' ');
      if (spaced && !this.together(token, leaving)) continue;
      if (!(leaving ? this.typeLeaving(token) : this.typeToken(token))) continue;
      const n = spaced ? len - 1 : len;
      this.accumulator.typed(spaced ? token.slice(0, -1) : token, n);
      // Its press is the word's last, counted as the mark's key is; its space ends the word, and
      // is counted with space only, as every space is.
      if (spaced) {
        this.wordBoundary(false);
        this.accumulator.space();
      }
      return { symbols: n, next };
    }
    return null;
  }

  /**
   * Type one of the tokens that start here: by the layout's own ways, and only where those type
   * none, by what a US pair gives, from the board as it was before they were tried. Where neither
   * does, what was held stays let go.
   */
  private typeNext(
    candidates: readonly [string, number, number][],
  ): { symbols: number; next: number } | null {
    const before = this.machine.state.snapshot();
    const holds = [...this.plannerHolds];
    // A layer left on is left only for what nothing types with it on.
    const own = this.typeFirst(candidates, false) ?? this.typeFirst(candidates, true);
    if (own) return own;
    if (candidates.some(([token]) => this.assumedFor(token).length > 0)) {
      this.putBack(before, holds);
      this.letGo.length = 0;
      const typed = this.typeAssuming(candidates);
      if (typed) return typed;
    }
    this.addToWord(this.letGo.splice(0));
    return null;
  }

  /**
   * The second pass, for what nothing types here by a way of its own: the same tries, by what only
   * a US pair gives, the machine assuming every pair meanwhile.
   */
  private typeAssuming(
    candidates: readonly [string, number, number][],
  ): { symbols: number; next: number } | null {
    this.assuming = true;
    this.machine.pairs = this.everyPair.shiftPairs;
    try {
      return this.typeFirst(candidates, false) ?? this.typeFirst(candidates, true);
    } finally {
      this.assuming = false;
      this.machine.pairs = this.compiled.shiftPairs;
    }
  }

  run(stream: string): SimulationResult {
    const steps = this.steps(stream, Infinity);
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
    }
  }

  /**
   * Type the stream, stopping after about every `every` symbols to say how many are done, so a
   * caller can let other work in, or give up; `run` goes through without stopping.
   */
  *steps(stream: string, every = 20_000): Generator<number, SimulationResult> {
    const max = this.options.maxSymbols ?? Infinity;
    let i = 0;
    let symbols = 0;
    let pause = every;
    while (i < stream.length && symbols < max) {
      if (symbols >= pause) {
        pause = symbols + every;
        yield symbols;
      }
      const cp = stream.codePointAt(i) as number;
      const g = String.fromCodePoint(cp);
      if (g === ' ') {
        this.wordBoundary(false);
        this.typeSpace();
        this.accumulator.space();
        i += 1;
        continue;
      }
      const candidates = this.tokenCandidates(stream, i);
      const typed = this.typeNext(candidates);
      if (typed) {
        symbols += typed.symbols;
        i = typed.next;
      } else {
        this.accumulator.untyped(g);
        this.wordBoundary(true);
        symbols += 1;
        i += g.length;
      }
    }
    this.wordBoundary(false);
    // The last word is in; holds still down come up after it.
    this.accumulator.commit(this.releaseHolds(), false);
    const { tables, coverage, events } = this.accumulator.finish();
    return { tables, coverage, events, producers: this.index };
  }
}

/** A letter or a digit: what a token that ends on a space may not have before it. */
const HAS_LETTER = /[\p{L}\p{N}]/u;

export function simulate(
  compiled: CompiledLayout,
  stream: string,
  options: SimulateOptions,
): SimulationResult {
  return new Simulator(compiled, options).run(stream);
}

export interface ExplainStep {
  key: string;
  layer: string;
  finger: Finger | 'multi';
  kind: KeyEvent['kind'];
  keyKind: KeyEvent['keyKind'];
  label: string;
  symbols: string;
  wastedOneShot: boolean;
}

/** Trace how a word (or short text) is typed. */
export function explain(
  compiled: CompiledLayout,
  text: string,
  options: SimulateOptions,
): { steps: ExplainStep[]; coverage: Coverage; presses: number } {
  const nfc = text.normalize('NFC');
  const stream = options.caseMode === 'fold' ? nfc.toLowerCase() : nfc;
  const sim = new Simulator(compiled, { ...options, collectEvents: true });
  const r = sim.run(stream);
  const steps: ExplainStep[] = (r.events ?? []).map((e) => {
    const pos = compiled.positions[e.pos];
    return {
      key: pos.id,
      layer: compiled.layers[e.layer]?.name ?? String(e.layer),
      finger: pos.fingers.length === 1 ? pos.fingers[0] : 'multi',
      kind: e.kind,
      keyKind: e.keyKind,
      label: e.label,
      symbols: e.symbols,
      wastedOneShot: e.wastedOneShot,
    };
  });
  return {
    steps,
    coverage: r.coverage,
    presses: steps.filter((s) => s.kind !== 'hold_release').length,
  };
}

const memo = new WeakMap<CompiledLayout, ReadonlyMap<string, string>>();

/**
 * The US Shift pairs a layout relies on: those whose character it does not already type whatever
 * came before, with no modifier but either Shift. Whether it does is asked of the resolver, on the
 * layout with no pair assumed. They are what an unplanned Shift over a key gives, what the producer
 * list shows and what the key editor suggests. Whether the planner assumes a pair to type a
 * character is decided where it types it, after every way of its own has failed (`typeAssuming`).
 */
export function reliedPairs(compiled: CompiledLayout): ReadonlyMap<string, string> {
  const cached = memo.get(compiled);
  if (cached) return cached;
  const pairs = computeReliedPairs(compiled);
  memo.set(compiled, pairs);
  return pairs;
}

/** The layout with the pairs compiled, ready for analysis; the same one when there are none. */
export function withReliedPairs(compiled: CompiledLayout): CompiledLayout {
  return compiled.shiftPairs.size === 0
    ? compiled
    : { ...compiled, shiftPairs: reliedPairs(compiled) };
}

function computeReliedPairs(compiled: CompiledLayout): ReadonlyMap<string, string> {
  if (compiled.shiftPairs.size === 0) return compiled.shiftPairs;
  const bare: CompiledLayout = { ...compiled, shiftPairs: new Map() };
  const types = (producerIndex: ProducerIndex, symbol: string): boolean =>
    explain(bare, symbol, {
      caseMode: 'model',
      crossWord: 'reset',
      typingPaths: {},
      producerIndex,
    })
      .steps.map((s) => s.symbols)
      .join('') === symbol;
  const pairs = new Map<string, string>();
  const index = enumerateProducers(bare, 'model');
  for (const [plain, shifted] of compiled.shiftPairs) {
    const ways = index.bySymbol.get(shifted)?.filter(unconditional) ?? [];
    if (
      !ways.length ||
      !types({ ...index, bySymbol: new Map(index.bySymbol).set(shifted, ways) }, shifted)
    )
      pairs.set(plain, shifted);
  }
  return pairs;
}
