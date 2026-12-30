import { composeDeadKey, deadKeyCompositions, shiftSymbol } from '../host/locale.js';
import type { CompiledLayout } from '../layout/compile.js';
import type { Binding, Mod, ModChoice } from '../layout/types.js';
import { blockedThumbs } from './activators.js';
import {
  CAPS_WORD_RE,
  isAlphaSymbol,
  type ProducerKind,
  SENTENCE_ENDS,
  SENTENCE_LETTER_RE,
} from './machine.js';
import { heldChoices, throughMorph } from './mod-needs.js';

export interface ProducerStep {
  /** Layer whose binding must handle the press (null for chords). */
  layer: number | null;
  /** Position index (physical key, or chord virtual position). */
  pos: number;
  /** Binding object expected at that position (identity check after resolution). */
  binding: Binding;
  /** A hold is pressed past the tapping term and let go: what a tap-hold's hold does. */
  mode: 'tap' | 'hold' | 'chord';
  taps: number;
  combo?: number;
  /** A chord held past the tapping term and let go: what a tap-hold's hold does on a combo. */
  held?: boolean;
}

export interface Producer {
  id: string;
  /** Text actually emitted by this producer, before corpus normalization. */
  symbols: string;
  kind: ProducerKind;
  steps: ProducerStep[];
  /** Applicability conditions. */
  afterAny?: string[];
  /** Applicable only after a press whose binding carried one of these tags. */
  afterTags?: string[];
  /** Modifiers the producer needs held, a choice each. Always a list, never undefined. */
  mods: ModChoice[];
  /**
   * A dead-key producer's modifiers for the accent itself, a dead key's shifted half; `mods` then
   * belong to the letter it accents.
   */
  deadMods?: ModChoice[];
  /** Estimated physical presses including one layer activation when off the base layer. */
  cost: number;
  /** True when the producer is a dynamic branch (adaptive/repeat) whose output depends on state. */
  dynamic: boolean;
  /** A combo's: what its binding types through, an adaptive branch or a repeat, as a key's kind is. */
  via?: ProducerKind;
  /** A Shift pair the layout does not write: typed only where no other way does. */
  assumed?: boolean;
}

interface StaticOutput {
  symbols: string;
  afterAny?: string[];
  afterTags?: string[];
  mods?: ModChoice[];
  /** Modifiers that must not be held: the plain part of a mod morph is chosen without them. */
  forbid?: Mod[];
  taps: number;
  kind: ProducerKind;
  suffix: string;
  dynamic: boolean;
  /** A Shift pair the layout does not write: typed only where no other way does. */
  assumed?: boolean;
}

const MAX_DEPTH = 16;

/** Enumerate the textual outputs a binding can produce when tapped (static analysis). */
export function staticOutputs(
  b: Binding,
  pairs: ReadonlyMap<string, string> = new Map(),
  depth = 0,
): StaticOutput[] {
  if (depth > MAX_DEPTH) return [];
  switch (b.kind) {
    case 'kp': {
      if (b.symbol === undefined) return [];
      const out: StaticOutput[] = [
        { symbols: b.symbol, taps: 1, kind: 'direct', suffix: '', dynamic: false },
      ];
      if (b.shifted !== undefined)
        out.push({
          symbols: b.shifted,
          taps: 1,
          kind: 'direct',
          suffix: '#shifted',
          mods: [['LSHIFT', 'RSHIFT']],
          dynamic: false,
        });
      else {
        const pair = pairs.get(b.symbol);
        if (pair !== undefined)
          out.push({
            symbols: pair,
            taps: 1,
            kind: 'direct',
            suffix: '#shifted',
            mods: [['LSHIFT', 'RSHIFT']],
            dynamic: false,
            assumed: true,
          });
      }
      return out;
    }
    case 'unicode': {
      const out: StaticOutput[] = [
        { symbols: b.symbol, taps: 1, kind: 'direct', suffix: '', dynamic: false },
      ];
      if (b.shiftedSymbol)
        out.push({
          symbols: b.shiftedSymbol,
          taps: 1,
          kind: 'direct',
          suffix: '#shifted',
          mods: [['LSHIFT', 'RSHIFT']],
          dynamic: false,
        });
      return out;
    }
    case 'macro':
      // A macro that types nothing is no way to type anything.
      return macroOutputs(b, depth, macroStart(pairs))
        .filter((c) => c.symbols.length > 0)
        .map((c, i) => ({
          symbols: c.symbols,
          taps: 1,
          kind: 'macro' as ProducerKind,
          suffix: i ? `#${i}` : '',
          afterAny: c.afterAny,
          afterTags: c.afterTags,
          dynamic: c.dynamic,
        }));
    case 'adaptive': {
      const out: StaticOutput[] = [];
      (b.triggers ?? []).forEach((t, i) => {
        for (const o of staticOutputs(t.binding, pairs, depth + 1)) {
          out.push({
            ...o,
            kind: o.kind === 'direct' || o.kind === 'macro' ? 'adaptive' : o.kind,
            afterAny: o.afterAny ?? t.afterAny,
            afterTags: o.afterTags ?? t.afterTags,
            suffix: `#t${i}${o.suffix}`,
            dynamic: true,
          });
        }
      });
      if (b.default) {
        for (const o of staticOutputs(b.default, pairs, depth + 1)) {
          out.push({
            ...o,
            kind: o.kind === 'direct' || o.kind === 'macro' ? 'adaptive' : o.kind,
            suffix: `#default${o.suffix}`,
            dynamic: true,
          });
        }
      }
      return out;
    }
    case 'key_repeat':
      return [{ symbols: '', taps: 1, kind: 'repeat', suffix: '', dynamic: true }];
    case 'hold_tap':
      return staticOutputs(b.tap, pairs, depth + 1);
    case 'lt':
      return staticOutputs(b.tap, pairs, depth + 1);
    case 'mod_morph': {
      const out = staticOutputs(b.default, pairs, depth + 1).map((o) => inMorph(o, b, false));
      // Nothing is assumed inside the changed part of a Shift morph, Shift kept or not.
      const morphedPairs = b.mods.some((m) => m === 'LSHIFT' || m === 'RSHIFT')
        ? new Map<string, string>()
        : pairs;
      for (const o of staticOutputs(b.morphed, morphedPairs, depth + 1))
        out.push({ ...inMorph(o, b, true), suffix: `#morph${o.suffix}` });
      return out;
    }
    case 'layer_morph': {
      const out = staticOutputs(b.inactive, pairs, depth + 1);
      for (const o of staticOutputs(b.active, pairs, depth + 1))
        out.push({ ...o, suffix: `#lm${o.suffix}`, dynamic: true });
      return out;
    }
    case 'sentence_morph': {
      const out = staticOutputs(b.default, pairs, depth + 1);
      for (const o of staticOutputs(b.pending, pairs, depth + 1))
        out.push({ ...o, suffix: `#sm${o.suffix}`, dynamic: true });
      return out;
    }
    case 'sentence_space':
      return [{ symbols: ' ', taps: 1, kind: 'direct', suffix: '', dynamic: false }];
    case 'tap_dance': {
      const out: StaticOutput[] = [];
      b.bindings.forEach((x, i) => {
        for (const o of staticOutputs(x, pairs, depth + 1))
          out.push({ ...o, taps: i + 1, suffix: `#td${i + 1}${o.suffix}` });
      });
      return out;
    }
    default:
      return [];
  }
}

/**
 * What a binding types when held: a tap-hold's hold, which can be any behaviour a tap can, found
 * through the morphs that pick between parts. A tap dance on a hold has one tap only.
 */
export function holdOutputs(
  b: Binding,
  pairs: ReadonlyMap<string, string>,
  depth = 0,
): StaticOutput[] {
  if (depth > MAX_DEPTH) return [];
  switch (b.kind) {
    case 'hold_tap':
      return staticOutputs(b.hold, pairs, depth + 1)
        .filter((o) => o.taps === 1)
        .map((o) => ({ ...o, suffix: `#hold${o.suffix}` }));
    case 'mod_morph': {
      const out = holdOutputs(b.default, pairs, depth + 1).map((o) => inMorph(o, b, false));
      // Nothing is assumed inside the changed part of a Shift morph, Shift kept or not.
      const morphedPairs = b.mods.some((m) => m === 'LSHIFT' || m === 'RSHIFT')
        ? new Map<string, string>()
        : pairs;
      for (const o of holdOutputs(b.morphed, morphedPairs, depth + 1))
        out.push({ ...inMorph(o, b, true), suffix: `#morph${o.suffix}` });
      return out;
    }
    case 'layer_morph': {
      const out = holdOutputs(b.inactive, pairs, depth + 1);
      for (const o of holdOutputs(b.active, pairs, depth + 1))
        out.push({ ...o, suffix: `#lm${o.suffix}`, dynamic: true });
      return out;
    }
    case 'sentence_morph': {
      const out = holdOutputs(b.default, pairs, depth + 1);
      for (const o of holdOutputs(b.pending, pairs, depth + 1))
        out.push({ ...o, suffix: `#sm${o.suffix}`, dynamic: true });
      return out;
    }
    default:
      return [];
  }
}

/** An output of a morph's plain or changed part, with what that part needs of the modifiers. */
function inMorph(
  o: StaticOutput,
  b: Extract<Binding, { kind: 'mod_morph' }>,
  changed: boolean,
): StaticOutput {
  const needs = throughMorph({ choices: o.mods ?? [], forbid: o.forbid ?? [] }, b, changed);
  return { ...o, mods: [...needs.choices], forbid: [...needs.forbid] };
}

// ---------------------------------------------------------------------------- macros

/**
 * What a macro's steps typed so far, and what they leave for the next step, as the machine runs
 * them one after another in one press.
 */
interface SoFar {
  symbols: string;
  /** The conditions on what came before the press, from a first step that depends on it. */
  afterAny?: string[];
  afterTags?: string[];
  dynamic: boolean;
  /** The last symbol pressed, before a dead key composed it: what a repeat repeats. */
  last: string | null;
  /** A sticky Shift a step armed, for the next keycode. */
  shift: boolean;
  /** Caps word, turned on by a step: letters are capitals; what keeps it on past them, else null. */
  caps: readonly string[] | null;
  /** The tap dances the steps tapped, which type when the outermost macro is done. */
  deferred: Binding[];
  /** Inside a macro not yet done: a tap dance waits; outside, as the waiting ones run, it types. */
  deferring: boolean;
  /** A dead key pressed, waiting for the next character. */
  dead: string | null;
  /** The last keycode ended a sentence: a sentence space now leaves a capital. */
  endsSentence: boolean;
  /** A capital a sentence space left, for the next keycode. */
  pending: boolean;
  /**
   * Whether a keycode was pressed in the macro yet: until one is, a capital a sentence space left
   * before the press may still be pending, which is not known here.
   */
  pressed: boolean;
  /** The tag of the binding that typed last: the macro's, or a step's own. */
  tag: string | null;
  /** Assumed US Shift pairs for the keycodes this macro's steps press. */
  pairs: ReadonlyMap<string, string>;
}

/** Alternatives a macro is followed through, at most: a branch a step depends on doubles them. */
const MACRO_WAYS = 8;

/** The steps a macro runs, in order: its text a press a character, its steps, then `then`. */
export function macroSteps(b: Extract<Binding, { kind: 'macro' }>): Binding[] {
  const steps: Binding[] = [];
  if (b.steps) steps.push(...b.steps);
  else if (b.symbols !== undefined)
    for (const g of Array.from(b.symbols.normalize('NFC'))) steps.push({ kind: 'kp', symbol: g });
  if (b.then) steps.push(...b.then);
  return steps;
}

/** A macro's state before any of its steps have run: nothing typed, nothing armed, nothing left. */
function macroStart(pairs: ReadonlyMap<string, string>): SoFar {
  return {
    symbols: '',
    dynamic: false,
    last: null,
    shift: false,
    caps: null,
    deferred: [],
    deferring: false,
    dead: null,
    endsSentence: false,
    pending: false,
    pressed: false,
    tag: null,
    pairs,
  };
}

/**
 * What a macro types, each way it can: its steps run in order, each as a key would on its own and
 * tapped once, as ZMK's macro taps it. A step arms what the next one types with, as the machine has
 * it: a sticky Shift, caps word, a dead key, a sentence's capital. A repeat repeats the macro's own
 * text, and an adaptive key after text takes the branch that text chooses; one before any text, as
 * its first step, depends on what came before the press, and makes the macro's ways conditions on
 * it. A repeat with nothing before it in the macro repeats what came before the press, which cannot
 * be known here: that way is none. So is one that types a keycode with no symbol.
 */
function macroOutputs(b: Extract<Binding, { kind: 'macro' }>, depth: number, from: SoFar): SoFar[] {
  if (depth > MAX_DEPTH) return [];
  // As the machine has it: the macro that starts the waiting runs the tap dances when it is done.
  const outermost = !from.deferring;
  let ways: SoFar[] = [{ ...from, tag: b.tag ?? from.tag, deferring: true }];
  for (const step of macroSteps(b)) {
    ways = ways.flatMap((w) => stepOutputs(step, w, depth + 1)).slice(0, MACRO_WAYS);
    if (ways.length === 0) return [];
  }
  // The tap dances the steps tapped type now, each its first tap, as their tapping terms run out.
  if (!outermost) return ways;
  ways = ways
    .flatMap((w) => {
      let now: SoFar[] = [{ ...w, deferred: [], deferring: false }];
      for (const dance of w.deferred) now = now.flatMap((x) => stepOutputs(dance, x, depth + 1));
      return now;
    })
    .slice(0, MACRO_WAYS);
  return ways;
}

/** What caps word is after this text is typed: still on only if each character keeps it on. */
function capsAfter(caps: readonly string[] | null, text: string): readonly string[] | null {
  if (caps === null) return null;
  for (const g of Array.from(text.normalize('NFC')))
    if (!(CAPS_WORD_RE.test(g) || caps.includes(g))) return null;
  return caps;
}

/** What one step of a macro leaves, from what the steps before it left: one way, or several. */
function stepOutputs(step: Binding, w: SoFar, depth: number): SoFar[] {
  if (depth > MAX_DEPTH) return [];
  const tagged = (b: Binding): SoFar => {
    const tag = (b as { tag?: string }).tag;
    return tag === undefined ? w : { ...w, tag };
  };
  const at = tagged(step);
  switch (step.kind) {
    // A part chooser runs the part a tap chooses: a tap-hold's tap, a layer-tap's, a tap dance's
    // first.
    case 'hold_tap':
    case 'lt':
      return stepOutputs(step.tap, at, depth + 1);
    // ZMK decides a tap dance when its tapping term runs out: after the macro's other steps.
    case 'tap_dance':
      if (at.deferring) return [{ ...at, deferred: [...at.deferred, step] }];
      return step.bindings[0] ? stepOutputs(step.bindings[0], at, depth + 1) : [at];
    case 'sentence_morph':
      // Before any keycode in the macro, a capital left before the press may be pending: either
      // part, the pending one depending on it.
      if (!at.pressed)
        return [
          ...stepOutputs(step.default, at, depth + 1),
          ...stepOutputs(step.pending, { ...at, pending: true }, depth + 1).map((x) => ({
            ...x,
            dynamic: true,
          })),
        ];
      return stepOutputs(at.pending ? step.pending : step.default, at, depth + 1);
    case 'layer_morph':
      // Which layers are on is not known here: either part, the changed one depending on it.
      return [
        ...stepOutputs(step.inactive, at, depth + 1),
        ...stepOutputs(step.active, at, depth + 1).map((x) => ({ ...x, dynamic: true })),
      ];
    case 'mod_morph': {
      // Only a Shift a step armed is known held: with it, a Shift morph changes, typing without
      // it unless it keeps it. The Shift is used up only if the part pressed a keycode.
      const shiftMorph = step.mods.some((m) => m === 'LSHIFT' || m === 'RSHIFT');
      if (at.shift && shiftMorph) {
        const keep = step.keepMods?.some((m) => m === 'LSHIFT' || m === 'RSHIFT') ?? false;
        // Nothing is assumed inside the changed part of a Shift morph, Shift kept or not.
        return stepOutputs(step.morphed, { ...at, shift: keep, pairs: new Map() }, depth + 1).map(
          (x) => {
            const typedSome = x.symbols !== at.symbols || (x.dead !== null && x.dead !== at.dead);
            return { ...x, shift: typedSome ? x.shift : at.shift || x.shift };
          },
        );
      }
      return stepOutputs(step.default, at, depth + 1);
    }
    case 'adaptive': {
      if (at.symbols !== '' || at.last !== null) {
        // After text, the branch that text chooses, as the machine picks it: the first that matches.
        const t = (step.triggers ?? []).find((t) => afterMatches(t, at));
        const chosen = t?.binding ?? step.default;
        return chosen ? stepOutputs(chosen, at, depth + 1) : [at];
      }
      // First: each branch is a way, on what came before the press.
      const out: SoFar[] = [];
      for (const t of step.triggers ?? []) {
        const cond = {
          ...(t.afterAny?.length ? { afterAny: t.afterAny } : {}),
          ...(t.afterTags?.length ? { afterTags: t.afterTags } : {}),
        };
        if (!cond.afterAny && !cond.afterTags) continue;
        for (const x of stepOutputs(t.binding, at, depth + 1))
          out.push({ ...x, ...cond, dynamic: true });
      }
      if (step.default)
        for (const x of stepOutputs(step.default, at, depth + 1)) out.push({ ...x, dynamic: true });
      // With no default, a press after nothing a branch follows does nothing here.
      else out.push({ ...at, dynamic: true });
      return out;
    }
    case 'macro':
      return macroOutputs(step, depth + 1, at);
    case 'kp':
      if (step.symbol === undefined) return [];
      return [typed(at, step.symbol, step.shifted)];
    case 'unicode': {
      const shifted = at.shift || (at.caps !== null && isAlphaSymbol(step.symbol));
      const text = shifted && step.shiftedSymbol ? step.shiftedSymbol : step.symbol;
      // zmk-unicode's run of keys takes a capital, keeps the character's case, and leaves nothing a
      // repeat can follow.
      const next = typed({ ...at, pending: false, shift: false, caps: null }, text);
      return [
        {
          ...next,
          // Judged on what came out, a dead key's accent included.
          caps: capsAfter(at.caps, next.symbols.slice(at.symbols.length)),
          last: null,
          endsSentence: false,
          tag: null,
        },
      ];
    }
    case 'key_repeat':
      // Nothing to repeat: after a Unicode character in the macro, the repeat types nothing but is
      // a keycode; first in the macro, it repeats what came before the press, not known here.
      if (at.last === null) return at.pressed ? [{ ...at, shift: false }] : [];
      return [typed(at, at.last)];
    case 'sentence_space': {
      const ends = at.endsSentence;
      const next = typed({ ...at, shift: false }, ' ', undefined, true);
      return [{ ...next, shift: false, pending: ends }];
    }
    case 'dead_key': {
      const dead = at.shift && step.shifted !== undefined ? step.shifted : step.diacritic;
      return [{ ...at, dead, shift: false, pending: false, endsSentence: false, pressed: true }];
    }
    case 'sk':
      return [
        {
          ...at,
          shift: at.shift || step.mod === 'LSHIFT' || step.mod === 'RSHIFT',
          pending: false,
          endsSentence: false,
          pressed: true,
        },
      ];
    case 'mod':
      return [{ ...at, pending: false, endsSentence: false, pressed: true }];
    case 'caps_word':
      return [
        {
          ...at,
          caps: at.caps !== null ? null : (step.continueList ?? ['_', 'Backspace', 'Delete']),
        },
      ];
    default:
      // A layer key, transparent, nothing: no text, and the next step types as it would.
      return [at];
  }
}

/**
 * A symbol pressed in a macro, as `emit` types it: shifted by a sticky Shift, or by caps word if a
 * letter; a sentence's capital on a letter a–z; composed with a dead key waiting. A sentence space
 * is pressed unshifted.
 */
function typed(w: SoFar, symbol: string, shifted?: string, space = false): SoFar {
  const alpha = isAlphaSymbol(symbol);
  let pressed =
    !space && (w.shift || (w.caps !== null && alpha))
      ? shiftSymbol(symbol, shifted, w.pairs)
      : symbol;
  if (w.pending && SENTENCE_LETTER_RE.test(pressed)) pressed = pressed.toUpperCase();
  const text = w.dead !== null && pressed.length ? composeDeadKey(w.dead, pressed) : pressed;
  return {
    ...w,
    symbols: w.symbols + text,
    caps: capsAfter(w.caps, text),
    last: pressed.length ? pressed : w.last,
    shift: false,
    dead: null,
    pending: false,
    pressed: true,
    endsSentence: SENTENCE_ENDS.has(pressed),
  };
}

/** Does an adaptive branch follow what a macro typed? As the machine matches it, by symbol. */
function afterMatches(t: { afterAny?: string[]; afterTags?: string[] }, w: SoFar): boolean {
  const tags = t.afterTags?.length ? t.afterTags : undefined;
  const keys = t.afterAny?.length ? t.afterAny : undefined;
  if (tags && (w.tag === null || !tags.includes(w.tag))) return false;
  if (keys === undefined) return tags !== undefined;
  const last = w.last;
  if (last === null) return false;
  return keys.some((a) => a === last || a.toLowerCase() === last.toLowerCase());
}

export interface ProducerIndex {
  /** symbol string → producers (default order). */
  bySymbol: Map<string, Producer[]>;
  byId: Map<string, Producer>;
  /** Longest multi-symbol string length. */
  maxLen: number;
  /** First graphemes of multi-grapheme producer strings. */
  multiStarts: Set<string>;
  /** Producers whose output or symbol context requires uppercase text in fold mode. */
  excludedByCase: Producer[];
}

function graphemeLength(s: string): number {
  return Array.from(s).length;
}

/**
 * Each layer's thumb keys that a thumb holding the layer on leaves out of reach (`blockedThumbs`):
 * nothing on them is typed, so what only they carry is unproducible.
 */
function blockedByLayer(compiled: CompiledLayout): ReadonlySet<number>[] {
  return compiled.layers.map((l) => new Set(blockedThumbs(compiled, l.idx)));
}

/** Whether a producer types its output directly through a combo. */
export const pressesCombo = (p: Producer) => p.kind === 'combo';

/**
 * Enumerate every way to produce each symbol string on the layout.
 */
export function enumerateProducers(
  compiled: CompiledLayout,
  caseMode: 'fold' | 'model',
  /** For mapping diagnostics only, never for simulation. */
  includeBlockedThumbs = false,
): ProducerIndex {
  const bySymbol = new Map<string, Producer[]>();
  const byId = new Map<string, Producer>();
  const excludedByCase: Producer[] = [];
  const add = (p: Producer) => {
    byId.set(p.id, p);
    const list = bySymbol.get(p.symbols) ?? [];
    list.push(p);
    bySymbol.set(p.symbols, list);
  };
  const fold = caseMode === 'fold';
  const blocked = includeBlockedThumbs
    ? compiled.layers.map(() => new Set<number>())
    : blockedByLayer(compiled);
  const excluded = (p: Producer): boolean =>
    fold &&
    (p.symbols !== p.symbols.toLowerCase() ||
      (compiled.hostLocale === 'symbols' &&
        !!p.afterAny?.length &&
        p.afterAny.every((a) => a !== a.toLowerCase())));

  for (const layer of compiled.layers) {
    for (let pos = 0; pos < compiled.keys.length; pos++) {
      const b = layer.bindings[pos];
      if (b.kind === 'trans' || b.kind === 'none' || blocked[layer.idx].has(pos)) continue;
      const keyId = compiled.keys[pos].id;
      const tapped = staticOutputs(b, compiled.shiftPairs).map((o) => ['tap', o] as const);
      const held = holdOutputs(b, compiled.shiftPairs).map((o) => ['hold', o] as const);
      for (const [mode, o] of [...tapped, ...held]) {
        const base =
          o.kind === 'repeat'
            ? 'repeat'
            : o.kind === 'adaptive'
              ? 'adaptive'
              : o.kind === 'macro'
                ? 'macro'
                : 'direct';
        // A part no modifiers held can choose, a morph's that the morph around it hides, is none.
        const mods = heldChoices({ choices: o.mods ?? [], forbid: o.forbid ?? [] });
        if (mods === null) continue;
        const id = `${base}:${layer.id}/${keyId}${o.suffix}`;
        const symbols = o.symbols;
        const p: Producer = {
          id,
          symbols,
          kind: o.kind,
          steps: [{ layer: layer.idx, pos, binding: b, mode, taps: o.taps }],
          afterAny: o.afterAny,
          afterTags: o.afterTags,
          mods,
          cost: o.taps + (layer.idx === 0 ? 0 : 1) + (mods.length ? 1 : 0),
          dynamic: o.dynamic,
          assumed: o.assumed,
        };
        if (excluded(p)) {
          excludedByCase.push(p);
          continue;
        }
        if (o.kind === 'repeat') {
          p.symbols = '';
        }
        add(p);
      }
    }
  }
  for (const c of compiled.combos) {
    if (c.role !== 'typing') continue;
    const tapped = staticOutputs(c.binding, compiled.shiftPairs).map((o) => [false, o] as const);
    const held = holdOutputs(c.binding, compiled.shiftPairs).map((o) => [true, o] as const);
    for (const [hold, o] of [...tapped, ...held]) {
      // A combo's shifted symbol or modifier morph needs its modifiers held, as a key's does.
      const mods = heldChoices({ choices: o.mods ?? [], forbid: o.forbid ?? [] });
      if (mods === null) continue;
      const step: ProducerStep = {
        layer: null,
        pos: c.pos,
        binding: c.binding,
        mode: 'chord',
        taps: o.taps,
        combo: c.idx,
        ...(hold ? { held: true } : {}),
      };
      const p: Producer = {
        id: `combo:${c.id}${o.suffix}`,
        symbols: o.symbols,
        kind: 'combo',
        steps: [step],
        afterAny: o.afterAny,
        afterTags: o.afterTags,
        mods,
        // Estimate physical keys, including every tap of a chord and a layer activation.
        cost:
          c.keys.length * o.taps +
          (c.layerMask === null || (c.layerMask & 1) !== 0 ? 0 : 1) +
          (mods.length ? 1 : 0),
        dynamic: o.dynamic,
        assumed: o.assumed,
        ...(o.kind === 'direct' ? {} : { via: o.kind }),
      };
      if (excluded(p)) {
        excludedByCase.push(p);
        continue;
      }
      add(p);
    }
  }
  // Folding letter case does not fold accents: Shift may still be needed to select a dead key's
  // accent for a lowercase letter.
  for (const p of deadKeyProducers(compiled, bySymbol, fold, blocked)) add(p);
  // Default ordering: assumed Shift pairs last, then dead keys (as in the resolver), then
  // estimated physical presses, non-combo before combo on a tie, then non-dynamic before dynamic.
  for (const [, list] of bySymbol) {
    list.sort(
      (a, b) =>
        Number(!!a.assumed) - Number(!!b.assumed) ||
        Number(a.kind === 'deadkey') - Number(b.kind === 'deadkey') ||
        a.cost - b.cost ||
        Number(pressesCombo(a)) - Number(pressesCombo(b)) ||
        Number(a.dynamic) - Number(b.dynamic) ||
        // Byte order, not locale order: this tie-break decides which producer types a symbol, and
        // the pinned reports depend on it.
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  }
  let maxLen = 1;
  const multiStarts = new Set<string>();
  for (const s of bySymbol.keys()) {
    const n = graphemeLength(s);
    if (n > 1) {
      maxLen = Math.max(maxLen, n);
      multiStarts.add(Array.from(s)[0]);
    }
  }
  return { bySymbol, byId, maxLen, multiStarts, excludedByCase };
}

/** The dead key a binding presses when tapped, past a tap-hold's or layer-tap's tap. */
function tappedDeadKey(b: Binding): Extract<Binding, { kind: 'dead_key' }> | null {
  if (b.kind === 'dead_key') return b;
  if (b.kind === 'hold_tap' || b.kind === 'lt') return tappedDeadKey(b.tap);
  return null;
}

/**
 * A dead key, then the letter it accents: one producer per dead key and per way of typing a letter
 * it composes with. Only plain, tapped letters count — an adaptive key's or a repeat's output
 * depends on what came before, and a held letter would hold through the accent. A dead key's shifted accent is
 * a way of its own, with shift on for the accent. A dead key is a key on a layer, or a combo.
 */
function deadKeyProducers(
  compiled: CompiledLayout,
  bySymbol: Map<string, Producer[]>,
  fold: boolean,
  blocked: readonly ReadonlySet<number>[],
): Producer[] {
  const sources: {
    id: string;
    step: ProducerStep;
    dk: Extract<Binding, { kind: 'dead_key' }>;
    cost: number;
  }[] = [];
  for (const layer of compiled.layers) {
    for (let pos = 0; pos < compiled.keys.length; pos++) {
      const b = layer.bindings[pos];
      const dk = blocked[layer.idx].has(pos) ? null : tappedDeadKey(b);
      if (!dk) continue;
      sources.push({
        id: `${layer.id}/${compiled.keys[pos].id}`,
        step: { layer: layer.idx, pos, binding: b, mode: 'tap', taps: 1 },
        dk,
        cost: 1 + (layer.idx === 0 ? 0 : 1),
      });
    }
  }
  for (const c of compiled.combos) {
    const dk = c.role === 'typing' ? tappedDeadKey(c.binding) : null;
    if (!dk) continue;
    const onBase = c.layerMask === null || (c.layerMask & 1) !== 0;
    sources.push({
      id: `combo:${c.id}`,
      step: { layer: null, pos: c.pos, binding: c.binding, mode: 'chord', taps: 1, combo: c.idx },
      dk,
      cost: c.keys.length + (onBase ? 0 : 1),
    });
  }

  const out: Producer[] = [];
  for (const { id, step, dk, cost } of sources) {
    const accents: [string, string, ModChoice[]][] = [[dk.diacritic, '', []]];
    if (dk.shifted !== undefined) accents.push([dk.shifted, '#shifted', [['LSHIFT', 'RSHIFT']]]);
    for (const [diacritic, suffix, deadMods] of accents) {
      for (const [base, composed] of deadKeyCompositions(diacritic)) {
        if (fold && base !== base.toLowerCase()) continue;
        for (const letter of bySymbol.get(base) ?? []) {
          if (letter.kind !== 'direct' && letter.kind !== 'combo') continue;
          if (letter.dynamic || letter.mods.length || letter.afterAny || letter.afterTags) continue;
          if (letter.steps.some((s) => s.mode === 'hold' || s.held)) continue;
          out.push({
            id: `deadkey:${id}${suffix}+${letter.id}`,
            symbols: composed,
            kind: 'deadkey',
            steps: [step, ...letter.steps],
            mods: [],
            ...(deadMods.length ? { deadMods } : {}),
            cost: cost + deadMods.length + letter.cost,
            dynamic: false,
          });
        }
      }
    }
  }
  return out;
}

/** Repeat-key producers (output depends on the previous symbol). */
export function repeatProducers(index: ProducerIndex): Producer[] {
  return index.bySymbol.get('') ?? [];
}
