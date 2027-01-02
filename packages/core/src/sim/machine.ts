import { composeDeadKey, hasShift, shiftSymbol, translateKeycode } from '../host/locale.js';
import type { CompiledLayout } from '../layout/compile.js';
import { short } from '../layout/labels.js';
import { type Chooser, type Choosing, isShiftMod, partOf } from '../layout/parts.js';
import {
  type AdaptiveTrigger,
  type Binding,
  type BindingKind,
  type Mod,
  modsMet,
} from '../layout/types.js';

export type KeyKind =
  | 'alpha'
  | 'layer_tap'
  | 'shift'
  | 'space'
  | 'repeat'
  | 'adaptive'
  | 'combo'
  | 'hold';

export type ProducerKind = 'direct' | 'combo' | 'adaptive' | 'repeat' | 'macro' | 'deadkey';

export type Action =
  | { type: 'tap'; pos: number; taps?: number }
  | { type: 'hold_press'; pos: number }
  | { type: 'hold_release'; pos: number }
  /**
   * `hold`: the keys are held together past the tapping term and let go, for a tap-hold's hold.
   * `taps`: how many times the keys are pressed together, for a tap dance on a combo.
   */
  | { type: 'chord'; combo: number; hold?: boolean; taps?: number };

export interface KeyEvent {
  kind: 'tap' | 'hold_press' | 'hold_release' | 'chord';
  /** Position index (physical key or chord virtual position). */
  pos: number;
  /** A keycode of this press took its character from an assumed US pair. */
  byPair?: boolean;
  /** Layer whose binding handled the event (highest active layer for chords). */
  layer: number;
  /** Text emitted by this event. */
  symbols: string;
  keyKind: KeyKind;
  /**
   * For a chord, the kind of key its binding acted as — an adaptive key, a repeat — so the
   * statistics count what a combo does as they would on a key. A chord's `keyKind` stays `combo`.
   */
  actsAs?: KeyKind;
  label: string;
  leafKind: BindingKind;
  /**
   * The layer this press was pressed for, when it types nothing and names one: a layer key held, a
   * one-shot layer, a toggle, a to-layer or an auto-layer, tapped, held or chorded. A toggle or an
   * auto-layer names its layer when it turns it off too, so a key is the same press either way.
   */
  reaches: number | null;
  producerKind?: ProducerKind;
  wastedOneShot: boolean;
  /** Bitmask of layers held (by hold presses) while this event happened. */
  underHold: number;
}

interface OneShot {
  layer: number;
  quickRelease: boolean;
  ignoreModifiers: boolean;
}

interface StickyMod {
  mod: Mod;
  quickRelease: boolean;
  ignoreModifiers: boolean;
}

interface HeldEntry {
  layer?: number;
  /**
   * On an `mo` hold that declares `requiresLayer`: the layer index it holds only while that layer
   * is active. The hold stays down either way; its layer joins the mask only when the prerequisite
   * is up, and leaves again when the prerequisite is released.
   */
  requiresLayer?: number | null;
  mod?: Mod;
  /** The modifiers held with `mod`. */
  also?: Mod[];
}

export interface Snapshot {
  persistentMask: number;
  locks: number;
  oneShots: OneShot[];
  held: [number, HeldEntry][];
  stickyMods: StickyMod[];
  capsWord: { continueList: string[]; mods: Mod[] } | null;
  autoLayer: { layer: number; continueList: string[] } | null;
  lastSymbol: string | null;
  lastKeycode: string | null;
  lastTag: string | null;
  pendingDeadKey: string | null;
  sentencePending: boolean;
  endsSentence: boolean;
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function sameSet(a: ReadonlySet<string>, b: readonly string[]): boolean {
  return a.size === b.length && b.every((x) => a.has(x));
}

export class MachineState {
  persistentMask = 1;
  locks = 0;
  oneShots: OneShot[] = [];
  held = new Map<number, HeldEntry>();
  stickyMods: StickyMod[] = [];
  capsWord: { continueList: Set<string>; mods: Mod[] } | null = null;
  autoLayer: { layer: number; continueList: Set<string> } | null = null;
  lastSymbol: string | null = null;
  lastKeycode: string | null = null;
  /**
   * Tag of the binding that produced the last press. Lets an adaptive branch depend on *how* a
   * symbol was typed: `u` from a `qu` macro is not the same as a plain `u`, and firmware can only
   * tell them apart by arming a one-shot layer.
   */
  lastTag: string | null = null;
  pendingDeadKey: string | null = null;
  /** A sentence space after a sentence's end left a capital for the next keycode pressed. */
  sentencePending = false;
  /** The last keycode pressed typed `.`, `?` or `!`, so a sentence space now leaves a capital. */
  endsSentence = false;

  snapshot(): Snapshot {
    return {
      persistentMask: this.persistentMask,
      locks: this.locks,
      oneShots: this.oneShots.map((o) => ({ ...o })),
      held: [...this.held.entries()].map(([k, v]) => [
        k,
        { ...v, ...(v.also && { also: [...v.also] }) },
      ]),
      stickyMods: this.stickyMods.map((s) => ({ ...s })),
      capsWord: this.capsWord
        ? { continueList: [...this.capsWord.continueList], mods: [...this.capsWord.mods] }
        : null,
      autoLayer: this.autoLayer
        ? { layer: this.autoLayer.layer, continueList: [...this.autoLayer.continueList] }
        : null,
      lastSymbol: this.lastSymbol,
      lastKeycode: this.lastKeycode,
      lastTag: this.lastTag,
      pendingDeadKey: this.pendingDeadKey,
      sentencePending: this.sentencePending,
      endsSentence: this.endsSentence,
    };
  }

  restore(s: Snapshot): void {
    this.persistentMask = s.persistentMask;
    this.locks = s.locks;
    this.oneShots = s.oneShots.map((o) => ({ ...o }));
    this.held = new Map(s.held.map(([k, v]) => [k, { ...v }]));
    this.stickyMods = s.stickyMods.map((x) => ({ ...x }));
    this.capsWord = s.capsWord
      ? { continueList: new Set(s.capsWord.continueList), mods: [...s.capsWord.mods] }
      : null;
    this.autoLayer = s.autoLayer
      ? { layer: s.autoLayer.layer, continueList: new Set(s.autoLayer.continueList) }
      : null;
    this.lastSymbol = s.lastSymbol;
    this.lastKeycode = s.lastKeycode;
    this.lastTag = s.lastTag;
    this.pendingDeadKey = s.pendingDeadKey;
    this.sentencePending = s.sentencePending;
    this.endsSentence = s.endsSentence;
  }

  /**
   * Is this the state a snapshot holds? Field by field, allocating nothing: it decides whether two
   * keys pressed from the same state leave the board in the same place.
   */
  matches(s: Snapshot): boolean {
    if (
      this.persistentMask !== s.persistentMask ||
      this.locks !== s.locks ||
      this.lastSymbol !== s.lastSymbol ||
      this.lastKeycode !== s.lastKeycode ||
      this.lastTag !== s.lastTag ||
      this.pendingDeadKey !== s.pendingDeadKey ||
      this.sentencePending !== s.sentencePending ||
      this.endsSentence !== s.endsSentence ||
      this.oneShots.length !== s.oneShots.length ||
      this.stickyMods.length !== s.stickyMods.length ||
      this.held.size !== s.held.length
    )
      return false;
    for (let i = 0; i < this.oneShots.length; i++) {
      const a = this.oneShots[i];
      const b = s.oneShots[i];
      if (
        a.layer !== b.layer ||
        a.quickRelease !== b.quickRelease ||
        a.ignoreModifiers !== b.ignoreModifiers
      )
        return false;
    }
    for (let i = 0; i < this.stickyMods.length; i++) {
      const a = this.stickyMods[i];
      const b = s.stickyMods[i];
      if (
        a.mod !== b.mod ||
        a.quickRelease !== b.quickRelease ||
        a.ignoreModifiers !== b.ignoreModifiers
      )
        return false;
    }
    for (const [pos, entry] of s.held) {
      const h = this.held.get(pos);
      if (
        !h ||
        h.layer !== entry.layer ||
        h.mod !== entry.mod ||
        h.requiresLayer !== entry.requiresLayer
      )
        return false;
      if (!sameList(h.also ?? [], entry.also ?? [])) return false;
    }
    const caps = this.capsWord;
    if ((caps === null) !== (s.capsWord === null)) return false;
    if (caps && s.capsWord) {
      if (!sameList(caps.mods, s.capsWord.mods)) return false;
      if (!sameSet(caps.continueList, s.capsWord.continueList)) return false;
    }
    const auto = this.autoLayer;
    if ((auto === null) !== (s.autoLayer === null)) return false;
    if (auto && s.autoLayer) {
      if (auto.layer !== s.autoLayer.layer) return false;
      if (!sameSet(auto.continueList, s.autoLayer.continueList)) return false;
    }
    return true;
  }

  heldLayerMask(activeMask = 0): number {
    let m = 0;
    for (const h of this.held.values()) {
      if (h.layer === undefined) continue;
      if (
        h.requiresLayer === undefined ||
        (h.requiresLayer !== null && (activeMask & (1 << h.requiresLayer)) !== 0)
      ) {
        m |= 1 << h.layer;
      }
    }
    return m;
  }

  heldMods(): Mod[] {
    const out: Mod[] = [];
    for (const h of this.held.values()) if (h.mod) out.push(h.mod, ...(h.also ?? []));
    return out;
  }
}

/** Bindings that only choose which of their parts a press runs: the press is that part. */
const PART_CHOOSERS: ReadonlySet<BindingKind> = new Set([
  'hold_tap',
  'mod_morph',
  'layer_morph',
  'sentence_morph',
  'tap_dance',
]);

interface ExecContext {
  mode: 'tap' | 'hold';
  pos: number;
  taps: number;
  out: string[];
  /**
   * What the key's own keycodes typed, each part of `out`, before a dead key pressed before it
   * accented it: what the board draws for the press, the `o` of a `´` then `o` that typed `ó`.
   */
  drawn: string[];
  /** Whether this press pressed a dead key itself, as a macro's step: its letters are drawn accented. */
  ownDeadKey: boolean;
  /** Binding kind that produced the outcome (innermost executed). */
  leaf: BindingKind;
  /**
   * The binding the press reached, past the ones that only choose a part (`PART_CHOOSERS`, and a
   * layer-tap tapped): what classifies the key, as the legend does.
   */
  outer: BindingKind | null;
  /** The layer the last layer behaviour that ran named. */
  reaches: number | null;
  emittedKeycode: boolean;
  modifierPress: boolean;
  suppressMods: Set<Mod>;
  /**
   * Inside the changed part of a Shift morph: assumed US Shift pairs do not apply, Shift kept by
   * `keepMods` or not.
   */
  noPairs?: boolean;
  /** A keycode of this press took its character from an assumed US pair. */
  byPair?: boolean;
  /** Tag of the most recently entered tagged binding, recorded on the next emit. */
  tag: string | null;
  depth: number;
  /**
   * How much of `out` caps word and the auto layer have already judged: a macro judges each step as
   * it is typed, as ZMK sees each of its keycodes, and the press's end judges the rest.
   */
  judged: number;
  /**
   * Inside a macro, the tap dances its steps tapped: ZMK decides a tap dance when its tapping term
   * runs out, after the macro's other steps, so they run when the outermost macro is done.
   */
  deferred: Binding[] | null;
  /** Inside a macro's steps, those it defers included. */
  inMacro?: boolean;
  /** The sticky modifiers present when the outermost macro began: not the macro's own. */
  outerSticky?: StickyMod[];
}

const ALPHA_RE = /^\p{L}$/u;
/**
 * What zmk-sentence-case ends a sentence at, and the letters its capital shifts: a–z only. The
 * module reads the keycode and its modifiers, a dot with none and `?` or `!` with Left Shift alone;
 * the symbol typed is the same on the `symbols` host, while on a keycode host it lets `?` typed with
 * Right Shift end a sentence too.
 */
export const SENTENCE_ENDS: ReadonlySet<string> = new Set(['.', '?', '!']);
export const SENTENCE_LETTER_RE = /^[a-z]$/;
/** What keeps caps word on besides its continue list, as ZMK has it: letters, digits, underscore. */
export const CAPS_WORD_RE = /^[\p{L}0-9_]$/u;

export function isAlphaSymbol(s: string): boolean {
  return ALPHA_RE.test(s);
}

function splitGraphemes(s: string): string[] {
  return Array.from(s.normalize('NFC'));
}

export interface ResolveResult {
  binding: Binding;
  layer: number;
}

const TAPPED: Choosing = { press: 'tap' };
const HELD: Choosing = { press: 'hold' };
/** The resolver looks at a tap dance and an adaptive key as they are, not at the part they type. */
const AS_THEY_ARE: ReadonlySet<Chooser> = new Set(['tap_dance', 'adaptive']);

/**
 * Deterministic, timing-free ZMK-like state machine.
 */
export class Machine {
  readonly state = new MachineState();
  /** The US Shift pairs a press gives: the layout's, or those the planner lets it assume. */
  pairs: ReadonlyMap<string, string>;
  private mask = 1;
  /** How a key is pressed under this machine's state, tapped and held, for `peelBinding`. */
  readonly pressed: Readonly<Record<'tap' | 'hold', Choosing>>;

  constructor(
    readonly compiled: CompiledLayout,
    private readonly foldedContext = false,
  ) {
    this.recomputeMask();
    this.pairs = compiled.shiftPairs;
    const machine = this;
    const pressed = (press: 'tap' | 'hold'): Choosing => ({
      press,
      // Read only when a morph asks: most keys have none.
      get mods() {
        return machine.activeMods();
      },
      layerOn: (l) => (machine.mask & (1 << (compiled.layerIndex.get(l) ?? 0))) !== 0,
      get sentencePending() {
        return machine.state.sentencePending;
      },
      stopAt: AS_THEY_ARE,
    });
    this.pressed = { tap: pressed('tap'), hold: pressed('hold') };
  }

  /** Active layer bitmask (base | persistent | one-shots | holds | auto-layer, then conditional layers). */
  activeMask(): number {
    return this.mask;
  }

  recomputeMask(): void {
    const s = this.state;
    let m = 1 | s.persistentMask | s.heldLayerMask();
    for (const o of s.oneShots) m |= 1 << o.layer;
    if (s.autoLayer) m |= 1 << s.autoLayer.layer;
    const c = this.compiled;
    const base = m & ~c.conditionalThenMask;
    m = base;
    for (let iter = 0; iter < 33; iter++) {
      let next = base | (s.heldLayerMask(m) & ~c.conditionalThenMask);
      for (const cl of c.conditionalLayers) {
        if ((m & cl.ifMask) === cl.ifMask) next |= 1 << cl.then;
      }
      if (next === m) break;
      m = next;
    }
    this.mask = m;
  }

  highestActiveLayer(mask = this.mask): number {
    return 31 - Math.clz32(mask);
  }

  isLayerActive(layer: number): boolean {
    return (this.mask & (1 << layer)) !== 0;
  }

  /** Layer walk from the highest active layer down; `trans` passes, `none` swallows. */
  resolve(pos: number, mask = this.mask): ResolveResult {
    const layers = this.compiled.layers;
    for (let li = layers.length - 1; li >= 0; li--) {
      if ((mask & (1 << li)) === 0) continue;
      const b = layers[li].bindings[pos];
      if (b.kind === 'trans') continue;
      return { binding: b, layer: li };
    }
    return { binding: { kind: 'none' }, layer: 0 };
  }

  activeMods(): Set<Mod> {
    const mods = new Set<Mod>(this.state.heldMods());
    for (const s of this.state.stickyMods) mods.add(s.mod);
    return mods;
  }

  perform(action: Action): KeyEvent[] {
    switch (action.type) {
      case 'tap': {
        const taps = action.taps ?? 1;
        const events: KeyEvent[] = [];
        for (let i = 0; i < taps; i++) {
          // Intermediate taps of a tap-dance produce no output; the last one carries the count.
          events.push(this.press(action.pos, 'tap', i === taps - 1 ? taps : 0));
        }
        return events;
      }
      case 'hold_press':
        return [this.press(action.pos, 'hold', 1)];
      case 'hold_release':
        return [this.release(action.pos)];
      case 'chord': {
        const taps = action.hold ? 1 : (action.taps ?? 1);
        const events: KeyEvent[] = [];
        // As with a key: the chords before the last produce nothing, the last carries the count.
        for (let i = 0; i < taps; i++)
          events.push(this.chord(action.combo, action.hold ?? false, i === taps - 1 ? taps : 0));
        return events;
      }
    }
  }

  private newContext(mode: 'tap' | 'hold', pos: number, taps: number): ExecContext {
    return {
      mode,
      pos,
      taps,
      out: [],
      drawn: [],
      ownDeadKey: false,
      leaf: 'none',
      outer: null,
      reaches: null,
      emittedKeycode: false,
      modifierPress: false,
      suppressMods: new Set(),
      tag: null,
      depth: 0,
      judged: 0,
      deferred: null,
    };
  }

  private press(pos: number, mode: 'tap' | 'hold', taps: number): KeyEvent {
    const armedBefore = this.state.oneShots.slice();
    const stickyBefore = this.state.stickyMods.slice();
    const maskAtPress = this.mask;
    const heldBefore = this.state.heldLayerMask(this.mask);
    const { binding, layer } = this.resolve(pos, maskAtPress);
    const ctx = this.newContext(mode, pos, taps);
    if (taps === 0) {
      // Intermediate tap of a tap-dance: no behavior runs yet.
      ctx.leaf = 'tap_dance';
      ctx.outer = 'tap_dance';
    } else {
      this.run(binding, ctx);
    }
    // A tap dance is decided on its last tap: the taps before it leave one-shots and the rest as
    // they were, for the binding the last tap runs.
    const wasted = taps === 0 ? false : this.postStep(ctx, armedBefore, stickyBefore, layer);
    this.recomputeMask();
    // An `mo` hold whose gate is shut claims no reach: its layer joins the mask only while the
    // layer it requires is active, judged against the mask after this press, whatever else the
    // press left active. The hold entry stays down either way, so a later activation of the
    // prerequisite still reaches the target.
    let reaches = reachedBy(ctx);
    if (mode === 'hold' && reaches !== null) {
      const held = this.state.held.get(pos);
      if (
        held !== undefined &&
        held.layer === reaches &&
        held.requiresLayer !== undefined &&
        (held.requiresLayer === null || (this.mask & (1 << held.requiresLayer)) === 0)
      )
        reaches = null;
    }
    return {
      kind: mode === 'hold' ? 'hold_press' : 'tap',
      pos,
      layer,
      symbols: ctx.out.join(''),
      keyKind: classify(ctx, mode),
      label: labelFor(this.compiled, ctx, binding, layer),
      leafKind: ctx.leaf,
      reaches,
      wastedOneShot: wasted,
      underHold: heldBefore,
      ...(ctx.byPair && { byPair: true }),
    };
  }

  private release(pos: number): KeyEvent {
    const entry = this.state.held.get(pos);
    const heldBefore = this.state.heldLayerMask(this.mask);
    const layer = entry?.layer ?? this.highestActiveLayer();
    this.state.held.delete(pos);
    this.recomputeMask();
    return {
      kind: 'hold_release',
      pos,
      layer,
      symbols: '',
      keyKind: 'hold',
      label:
        entry?.layer !== undefined
          ? `⇩${this.compiled.layers[entry.layer]?.name ?? entry.layer}`
          : entry?.mod
            ? `⇩${entry.mod}`
            : '⇩',
      leafKind: entry?.layer !== undefined ? 'mo' : 'mod',
      reaches: null,
      wastedOneShot: false,
      underHold: heldBefore,
    };
  }

  /** Can this combo fire right now? (ZMK filters candidates against the single highest active layer.) */
  comboAvailable(comboIdx: number): boolean {
    const c = this.compiled.combos[comboIdx];
    if (c.layerMask === null) return true;
    return (c.layerMask & (1 << this.highestActiveLayer())) !== 0;
  }

  private chord(comboIdx: number, hold: boolean, taps = 1): KeyEvent {
    const c = this.compiled.combos[comboIdx];
    const armedBefore = this.state.oneShots.slice();
    const stickyBefore = this.state.stickyMods.slice();
    const heldBefore = this.state.heldLayerMask(this.mask);
    const layer = this.highestActiveLayer();
    const ctx = this.newContext(hold ? 'hold' : 'tap', c.pos, taps);
    if (taps === 0) {
      // Intermediate chord of a tap dance: no behavior runs yet.
      ctx.leaf = 'tap_dance';
      ctx.outer = 'tap_dance';
    } else if (this.comboAvailable(comboIdx)) this.run(c.binding, ctx);
    // A held chord is let go in the same action: nothing it held stays down. An `mo` hold whose
    // gate is shut claims no reach, as a gated hold's press does: the held entry's requiresLayer
    // is checked against the mask after this chord, taken before the release.
    const gated = hold ? this.state.held.get(c.pos) : undefined;
    if (hold) this.state.held.delete(c.pos);
    // As on a key, the chords before a tap dance's last leave one-shots and the rest as they were.
    const wasted = taps === 0 ? false : this.postStep(ctx, armedBefore, stickyBefore, layer);
    this.recomputeMask();
    let reaches = reachedBy(ctx);
    if (
      gated !== undefined &&
      gated.layer === reaches &&
      gated.requiresLayer !== undefined &&
      (gated.requiresLayer === null || (this.mask & (1 << gated.requiresLayer)) === 0)
    )
      reaches = null;
    return {
      kind: 'chord',
      pos: c.pos,
      layer,
      symbols: ctx.out.join(''),
      keyKind: 'combo',
      actsAs: classify(ctx, hold ? 'hold' : 'tap'),
      // Named as a key with its binding would be: what it types, else the layer or accent it gives.
      label: labelFor(this.compiled, ctx, c.binding, layer) || c.id,
      leafKind: ctx.leaf,
      reaches,
      wastedOneShot: wasted,
      underHold: heldBefore,
      ...(ctx.byPair && { byPair: true }),
    };
  }

  private postStep(
    ctx: ExecContext,
    armedBefore: OneShot[],
    stickyBefore: StickyMod[],
    layer: number,
  ): boolean {
    const s = this.state;
    let wasted = false;
    const layerKinds: BindingKind[] = [
      'none',
      'sl',
      'tog',
      'to',
      'mo',
      'lt',
      'auto_layer',
      'caps_word',
    ];
    for (const os of armedBefore) {
      if (ctx.modifierPress && os.ignoreModifiers) continue;
      const i = s.oneShots.indexOf(os);
      if (i >= 0) s.oneShots.splice(i, 1);
      if (ctx.modifierPress || layer !== os.layer || layerKinds.includes(ctx.leaf)) wasted = true;
    }
    for (const sm of stickyBefore) {
      let consume = false;
      if (ctx.emittedKeycode) consume = true;
      else if (ctx.modifierPress && !sm.ignoreModifiers) consume = true;
      if (consume) {
        const i = s.stickyMods.indexOf(sm);
        if (i >= 0) s.stickyMods.splice(i, 1);
      }
    }
    if (ctx.emittedKeycode) this.judgeWord(ctx.out.slice(ctx.judged));
    return wasted;
  }

  /**
   * What was typed ends caps word, or the auto layer, unless each character keeps it going: a
   * letter, a digit or `_` for caps word, a letter for the auto layer, or one on its continue list.
   */
  private judgeWord(typed: readonly string[]): void {
    const s = this.state;
    if (s.capsWord) {
      for (const sym of typed) {
        for (const g of splitGraphemes(sym)) {
          if (!(CAPS_WORD_RE.test(g) || s.capsWord.continueList.has(g))) {
            s.capsWord = null;
            break;
          }
        }
        if (!s.capsWord) break;
      }
    }
    if (s.autoLayer) {
      for (const sym of typed) {
        for (const g of splitGraphemes(sym)) {
          if (!(isAlphaSymbol(g) || s.autoLayer.continueList.has(g))) {
            s.autoLayer = null;
            break;
          }
        }
        if (!s.autoLayer) break;
      }
    }
  }

  private effectiveShift(ctx: ExecContext, forAlpha: boolean): boolean {
    for (const m of this.state.heldMods())
      if ((m === 'LSHIFT' || m === 'RSHIFT') && !ctx.suppressMods.has(m)) return true;
    for (const sm of this.state.stickyMods)
      if ((sm.mod === 'LSHIFT' || sm.mod === 'RSHIFT') && !ctx.suppressMods.has(sm.mod))
        return true;
    if (forAlpha && this.state.capsWord && hasShift(this.state.capsWord.mods)) return true;
    return false;
  }

  /** Whether the Shift in effect is one the running macro armed itself. */
  private ownShift(ctx: ExecContext): boolean {
    if (!ctx.inMacro) return false;
    for (const m of this.state.heldMods())
      if ((m === 'LSHIFT' || m === 'RSHIFT') && !ctx.suppressMods.has(m)) return false;
    for (const sm of this.state.stickyMods)
      if (
        (sm.mod === 'LSHIFT' || sm.mod === 'RSHIFT') &&
        !ctx.suppressMods.has(sm.mod) &&
        ctx.outerSticky?.includes(sm)
      )
        return false;
    return true;
  }

  /**
   * A keycode is pressed, as zmk-sentence-case's listener sees each one: it takes a capital still
   * pending, which shifts it only when it is a letter a–z, and it is the end of a sentence or not.
   * What it types, `symbol`, comes back as typed.
   */
  private keycodePressed(symbol: string): string {
    const s = this.state;
    let typed = symbol;
    if (s.sentencePending) {
      s.sentencePending = false;
      if (SENTENCE_LETTER_RE.test(symbol)) typed = symbol.toUpperCase();
    }
    s.endsSentence = SENTENCE_ENDS.has(typed);
    return typed;
  }

  private emit(ctx: ExecContext, pressed: string, keycode: string | null): void {
    const s = this.state;
    const symbol = this.keycodePressed(pressed);
    let text = symbol;
    // A dead key pressed before this key accents its letter, which the key draws plain; one this
    // press pressed itself, as a macro's step, is part of what it draws.
    let drawn = text;
    if (s.pendingDeadKey !== null && text.length) {
      text = composeDeadKey(s.pendingDeadKey, text);
      s.pendingDeadKey = null;
      if (ctx.ownDeadKey) drawn = text;
    }
    if (text.length) {
      ctx.out.push(text);
      ctx.drawn.push(drawn);
    }
    ctx.emittedKeycode = true;
    s.lastSymbol = symbol.length ? symbol : s.lastSymbol;
    s.lastKeycode = keycode ?? (symbol.length ? symbol : s.lastKeycode);
    s.lastTag = ctx.tag;
  }

  /**
   * Does this adaptive branch apply? Both conditions must hold when both are declared. An empty
   * list declares nothing, as the editor writes one: a branch with tags and no symbols follows any
   * symbol from a tagged key, and one with neither — a branch just added — never fires.
   */
  private triggerMatches(t: AdaptiveTrigger, strict: boolean): boolean {
    const tags = t.afterTags?.length ? t.afterTags : undefined;
    const keys = t.afterAny?.length ? t.afterAny : undefined;
    if (tags) {
      const last = this.state.lastTag;
      if (last === null || !tags.includes(last)) return false;
    }
    if (keys === undefined) return tags !== undefined;
    return this.matchesTrigger(keys, strict);
  }

  private matchesTrigger(afterAny: string[], strict: boolean): boolean {
    const s = this.state;
    if (this.compiled.hostLocale === 'symbols') {
      const last = s.lastSymbol;
      if (last === null) return false;
      const lower = last.toLowerCase();
      for (const a of afterAny) {
        if (a === last || (!this.foldedContext && a.toLowerCase() === lower)) return true;
      }
      return false;
    }
    const last = s.lastKeycode;
    if (last === null) return false;
    for (const a of afterAny) {
      if (a === last) return true;
      if (!strict && last.endsWith(`(${a})`)) return true;
    }
    return false;
  }

  run(b: Binding, ctx: ExecContext): void {
    if (ctx.depth > 24) return;
    // A press counts as the part it runs, past the bindings that only choose a part: an adaptive
    // key on a tap-hold's tap is an adaptive key, as its legend says. A layer-tap tapped is its
    // tap.
    const choosesPart = PART_CHOOSERS.has(b.kind) || (b.kind === 'lt' && ctx.mode === 'tap');
    if (ctx.outer === null && !choosesPart) ctx.outer = b.kind;
    const tag = (b as { tag?: string }).tag;
    if (tag !== undefined) ctx.tag = tag;
    ctx.depth++;
    try {
      switch (b.kind) {
        case 'kp': {
          ctx.leaf = 'kp';
          if (this.compiled.hostLocale === 'symbols' || b.keycode === undefined) {
            const base = b.symbol ?? '';
            const alpha = isAlphaSymbol(base);
            const shifted = this.effectiveShift(ctx, alpha);
            if (shifted && b.shifted === undefined && !ctx.noPairs && !this.ownShift(ctx))
              ctx.byPair ||= this.pairs.has(base);
            const text = shifted
              ? shiftSymbol(base, b.shifted, ctx.noPairs ? undefined : this.pairs)
              : base;
            this.emit(ctx, text, null);
          } else {
            const mods = this.activeMods();
            for (const m of ctx.suppressMods) mods.delete(m);
            if (this.state.capsWord) for (const m of this.state.capsWord.mods) mods.add(m);
            const r = translateKeycode(this.compiled.hostLocale, b.keycode, mods);
            if (r === null) {
              this.emit(ctx, '', b.keycode);
            } else if (r.deadKey) {
              this.keycodePressed('');
              ctx.ownDeadKey = true;
              this.state.pendingDeadKey = r.deadKey;
              ctx.emittedKeycode = true;
              this.state.lastKeycode = b.keycode;
            } else {
              const alpha = isAlphaSymbol(r.symbol);
              if (alpha && !hasShift(mods) && this.state.capsWord === null)
                this.emit(ctx, r.symbol, b.keycode);
              else this.emit(ctx, r.symbol, b.keycode);
            }
          }
          return;
        }
        case 'trans':
        case 'none':
          ctx.leaf = b.kind;
          return;
        case 'mo':
          ctx.leaf = 'mo';
          if (ctx.mode === 'hold') {
            ctx.reaches = this.layerIdx(b.layer);
            // An `mo` that requires a layer stays held either way, but its layer joins the mask
            // only while the layer it names is active. An unknown name never opens the gate.
            const required =
              b.requiresLayer === undefined
                ? undefined
                : (this.compiled.layerIndex.get(b.requiresLayer) ?? null);
            this.state.held.set(
              ctx.pos,
              required === undefined
                ? { layer: ctx.reaches }
                : { layer: ctx.reaches, requiresLayer: required },
            );
          }
          return;
        case 'lt':
          if (ctx.mode === 'hold') {
            ctx.leaf = 'lt';
            ctx.reaches = this.layerIdx(b.layer);
            this.state.held.set(ctx.pos, { layer: ctx.reaches });
          } else this.run(b.tap, ctx);
          return;
        case 'hold_tap':
          if (ctx.mode === 'hold') this.run(b.hold, ctx);
          else this.run(b.tap, ctx);
          return;
        case 'sl':
          ctx.leaf = 'sl';
          ctx.reaches = this.layerIdx(b.layer);
          this.state.oneShots.push({
            layer: ctx.reaches,
            quickRelease: b.quickRelease ?? true,
            ignoreModifiers: b.ignoreModifiers ?? false,
          });
          return;
        case 'tog': {
          ctx.leaf = 'tog';
          ctx.reaches = this.layerIdx(b.layer);
          const bit = 1 << ctx.reaches;
          const on = (this.state.persistentMask & bit) !== 0;
          const mode = b.mode ?? 'flip';
          const turnOn = mode === 'on' ? true : mode === 'off' ? false : !on;
          if (turnOn) {
            this.state.persistentMask |= bit;
            this.state.locks |= bit;
          } else {
            this.state.persistentMask &= ~bit;
            this.state.locks &= ~bit;
          }
          return;
        }
        case 'to': {
          ctx.leaf = 'to';
          ctx.reaches = this.layerIdx(b.layer);
          const bit = 1 << ctx.reaches;
          this.state.persistentMask = 1 | bit;
          this.state.locks = bit;
          this.state.oneShots = [];
          this.state.autoLayer = null;
          for (const [k, v] of this.state.held)
            if (v.layer !== undefined) this.state.held.delete(k);
          return;
        }
        case 'sk':
          ctx.leaf = 'sk';
          ctx.modifierPress = true;
          this.keycodePressed('');
          this.state.stickyMods.push({
            mod: b.mod,
            quickRelease: b.quickRelease ?? false,
            ignoreModifiers: b.ignoreModifiers ?? true,
          });
          return;
        case 'mod':
          ctx.leaf = 'mod';
          ctx.modifierPress = true;
          this.keycodePressed('');
          if (ctx.mode === 'hold') {
            this.state.held.set(
              ctx.pos,
              b.also?.length ? { mod: b.mod, also: b.also } : { mod: b.mod },
            );
          }
          return;
        case 'caps_word':
          ctx.leaf = 'caps_word';
          if (this.state.capsWord) this.state.capsWord = null;
          else
            this.state.capsWord = {
              continueList: new Set(b.continueList ?? ['_', 'Backspace', 'Delete']),
              mods: b.mods ?? ['LSHIFT'],
            };
          return;
        case 'auto_layer': {
          ctx.leaf = 'auto_layer';
          const li = this.layerIdx(b.layer);
          ctx.reaches = li;
          if (this.state.autoLayer && this.state.autoLayer.layer === li)
            this.state.autoLayer = null;
          else
            this.state.autoLayer = {
              layer: li,
              continueList: new Set(b.continueList ?? ['_', 'Backspace']),
            };
          return;
        }
        case 'key_repeat':
          ctx.leaf = 'key_repeat';
          if (this.state.lastSymbol !== null) {
            const sym = this.state.lastSymbol;
            const alpha = isAlphaSymbol(sym);
            const shifted = this.effectiveShift(ctx, alpha);
            if (shifted && !ctx.noPairs && !this.ownShift(ctx)) ctx.byPair ||= this.pairs.has(sym);
            const text = shifted
              ? shiftSymbol(sym, undefined, ctx.noPairs ? undefined : this.pairs)
              : sym;
            this.emit(ctx, text, this.state.lastKeycode);
          } else ctx.emittedKeycode = true;
          return;
        case 'adaptive': {
          for (const t of b.triggers ?? []) {
            if (this.triggerMatches(t, b.strictModifiers ?? false)) {
              this.run(t.binding, ctx);
              return;
            }
          }
          if (b.default) this.run(b.default, ctx);
          else ctx.leaf = 'none';
          return;
        }
        case 'mod_morph': {
          const active = this.activeMods();
          const hit = modsMet(b.mods, active, ctx.suppressMods);
          if (hit) {
            const keep = new Set(b.keepMods ?? []);
            const saved = new Set(ctx.suppressMods);
            for (const m of b.mods) if (!keep.has(m)) ctx.suppressMods.add(m);
            // Nothing is assumed inside the changed part of a Shift morph, Shift kept or not.
            const savedNoPairs = ctx.noPairs;
            if (b.mods.some(isShiftMod)) ctx.noPairs = true;
            this.run(b.morphed, ctx);
            ctx.noPairs = savedNoPairs;
            ctx.suppressMods = saved;
          } else this.run(b.default, ctx);
          return;
        }
        case 'layer_morph': {
          const on = b.layers.some((l) => this.isLayerActive(this.layerIdx(l)));
          this.run(on ? b.active : b.inactive, ctx);
          return;
        }
        case 'sentence_morph':
          this.run(this.state.sentencePending ? b.pending : b.default, ctx);
          return;
        case 'sentence_space': {
          ctx.leaf = 'sentence_space';
          // As `&sentence_space` does: whether the keycode before ended a sentence is read first,
          // then the space is pressed, taking a capital still pending, and then one is left.
          const ends = this.state.endsSentence;
          this.emit(ctx, ' ', this.compiled.hostLocale === 'symbols' ? null : 'SPACE');
          this.state.sentencePending = ends;
          return;
        }
        case 'tap_dance': {
          // In a macro it types after the macro's other steps, when its tapping term runs out.
          if (ctx.deferred !== null) {
            ctx.deferred.push(b);
            return;
          }
          const n = Math.max(1, Math.min(ctx.taps || 1, b.bindings.length));
          this.run(b.bindings[n - 1], ctx);
          return;
        }
        case 'macro': {
          const steps: Binding[] = [];
          if (b.steps) steps.push(...b.steps);
          else if (b.symbols !== undefined)
            for (const g of splitGraphemes(b.symbols)) steps.push({ kind: 'kp', symbol: g });
          if (b.then) steps.push(...b.then);
          // Each step is tapped once, as ZMK's macro taps it: a tap-hold's tap, a tap dance's first.
          const wasInMacro = ctx.inMacro;
          ctx.inMacro = true;
          const savedMode = ctx.mode;
          const savedTaps = ctx.taps;
          ctx.mode = 'tap';
          ctx.taps = 1;
          const outermost = ctx.deferred === null;
          if (outermost) ctx.deferred = [];
          // A tap dance run after its macro is still inside it: the Shift it armed stays its own.
          if (!wasInMacro) ctx.outerSticky = this.state.stickyMods.slice();
          // The last step that turned a layer on, and what it was.
          let layerLeaf: BindingKind | null = null;
          const runStep = (step: Binding) => {
            const reached = ctx.reaches;
            ctx.reaches = null;
            // ZMK sees each step's keycodes as they come: a sticky modifier is used up by the next
            // one, and caps word and the auto layer judge each.
            const sticky = this.state.stickyMods.slice();
            const emitted = ctx.emittedKeycode;
            ctx.emittedKeycode = false;
            this.run(step, ctx);
            if (ctx.emittedKeycode) {
              this.state.stickyMods = this.state.stickyMods.filter((m) => !sticky.includes(m));
              this.judgeWord(ctx.out.slice(ctx.judged));
            }
            ctx.judged = ctx.out.length;
            ctx.emittedKeycode ||= emitted;
            if (ctx.reaches !== null) layerLeaf = ctx.leaf;
            else ctx.reaches = reached;
            this.recomputeMask();
          };
          for (const step of steps) runStep(step);
          if (outermost) {
            const later = ctx.deferred ?? [];
            ctx.deferred = null;
            for (const dance of later) runStep(dance);
          }
          ctx.mode = savedMode;
          ctx.taps = savedTaps;
          ctx.inMacro = wasInMacro;
          // One that types nothing and turns a layer on is pressed as the layer key it turns it on
          // with.
          ctx.leaf = ctx.out.length === 0 && layerLeaf !== null ? layerLeaf : 'macro';
          return;
        }
        case 'dead_key':
          ctx.leaf = 'dead_key';
          this.keycodePressed('');
          ctx.ownDeadKey = true;
          this.state.pendingDeadKey =
            b.shifted !== undefined && this.effectiveShift(ctx, false) ? b.shifted : b.diacritic;
          ctx.emittedKeycode = true;
          return;
        case 'unicode': {
          ctx.leaf = 'unicode';
          const shifted = this.effectiveShift(ctx, isAlphaSymbol(b.symbol));
          // zmk-unicode types the character as a run of keys of its own: the first takes a capital
          // still pending, the character keeps its case, and the run leaves nothing a repeat or an
          // adaptive key can follow.
          this.keycodePressed('');
          this.emit(ctx, shifted && b.shiftedSymbol ? b.shiftedSymbol : b.symbol, null);
          const s = this.state;
          s.lastSymbol = null;
          s.lastKeycode = null;
          s.lastTag = null;
          s.endsSentence = false;
          return;
        }
      }
    } finally {
      ctx.depth--;
    }
  }

  private layerIdx(id: string): number {
    const i = this.compiled.layerIndex.get(id);
    if (i === undefined) throw new Error(`Unknown layer ${id}`);
    return i;
  }
}

/** A press reaches a layer when it types nothing: a key that types and then arms a layer types. */
function reachedBy(ctx: ExecContext): number | null {
  return ctx.out.length === 0 ? ctx.reaches : null;
}

function classify(ctx: ExecContext, mode: 'tap' | 'hold'): KeyKind {
  // A hold that types is the key it types with, held a little longer.
  if (mode === 'hold' && ctx.out.length === 0) return 'hold';
  const outer = ctx.outer;
  if (ctx.out.length && ctx.out.join('') === ' ') return 'space';
  if (outer === 'adaptive') return 'adaptive';
  if (outer === 'key_repeat' || ctx.leaf === 'key_repeat') return 'repeat';
  switch (ctx.leaf) {
    case 'sl':
    case 'tog':
    case 'to':
    case 'mo':
    case 'lt':
      return 'layer_tap';
    case 'sk':
    case 'mod':
    case 'caps_word':
    case 'auto_layer':
      return 'shift';
    default:
      return 'alpha';
  }
}

function labelFor(
  compiled: CompiledLayout,
  ctx: ExecContext,
  binding: Binding,
  _layer: number,
): string {
  // The Repeat key is named as the board draws it, not by the letter it repeated: a list of pairs
  // would else show a thumb's Repeat and its space as `l␣`, a letter and a space on two keys.
  if (ctx.leaf === 'key_repeat') return '⟳';
  // A letter a dead key accented is named by the key's own letter: the dead key is its own press.
  const text = ctx.drawn.join('');
  // A space is drawn as the space bar draws it, alone or after a macro's text: `,␣`.
  if (text.length) return text.includes(' ') ? text.replaceAll(' ', '␣') : text;
  // A layer key is named as the board draws it: Alpha 2 is A2.
  const layerName = (id: string) =>
    short(compiled.layers[compiled.layerIndex.get(id) ?? 0]?.name ?? id);
  const b = partOf(binding, ctx.mode === 'hold' ? HELD : TAPPED);
  switch (b.kind) {
    case 'sl':
      return `→${layerName(b.layer)}`;
    case 'mo':
      return `⇩${layerName(b.layer)}`;
    case 'tog':
      return `⇄${layerName(b.layer)}`;
    case 'to':
      return `⇒${layerName(b.layer)}`;
    case 'sk':
      return b.mod.includes('SHIFT') ? '⇧' : `◇${b.mod}`;
    case 'mod':
      return b.mod.includes('SHIFT') ? '⇧' : `◆${b.mod}`;
    case 'caps_word':
      return '⇪';
    case 'auto_layer':
      return `⇪${layerName(b.layer)}`;
    case 'key_repeat':
      return '⟳';
    case 'adaptive':
      return '✦';
    case 'macro':
      return b.symbols ?? '⋯';
    case 'kp':
      return b.symbol ?? b.keycode ?? '';
    case 'dead_key':
      return b.diacritic;
    case 'unicode':
      return b.symbol;
    default:
      return '·';
  }
}

/** Peel morphs/hold-taps to the binding that would run for the given mode under the current machine state. */
export function peelBinding(machine: Machine, b: Binding, mode: 'tap' | 'hold'): Binding {
  return partOf(b, machine.pressed[mode]);
}
