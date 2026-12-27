import {
  type HostResult,
  hasShift,
  keycodeOutputs,
  outputName,
  sameOutput,
} from '../host/locale.js';
import { bindingParts, type CompiledLayout } from './compile.js';
import type { Binding } from './types.js';

type Outputs = NonNullable<ReturnType<typeof keycodeOutputs>>;

/** Caps Word applies its modifiers to keycodes, but only shifts letters in literal bindings. */
function capsModes(layouts: CompiledLayout[]) {
  const modes = new Map<string, { shift: boolean; altGr: boolean }>();
  function visit(b: Binding) {
    if (b.kind === 'caps_word') {
      const mods = b.mods ?? ['LSHIFT'];
      const shift = hasShift(mods);
      const altGr = mods.includes('RALT');
      if (shift || altGr) modes.set(`${shift}/${altGr}`, { shift, altGr });
    }
    for (const part of bindingParts(b)) visit(part);
  }
  for (const { layout } of layouts) {
    for (const layer of layout.layers) Object.values(layer.bindings).forEach(visit);
    for (const combo of layout.combos ?? []) visit(combo.binding);
  }
  return [...modes.values()];
}

function pair(base: HostResult, shift: HostResult, tag?: string): Binding {
  if (base.deadKey && shift.deadKey)
    return { kind: 'dead_key', diacritic: base.deadKey, shifted: shift.deadKey };
  if (shift.deadKey)
    return {
      kind: 'mod_morph',
      mods: ['LSHIFT', 'RSHIFT'],
      default: { kind: 'kp', symbol: base.symbol, tag },
      morphed: { kind: 'dead_key', diacritic: shift.deadKey },
    };
  return { kind: 'kp', symbol: base.symbol, shifted: shift.symbol, tag };
}

/** Keep the original keycode whenever both hosts agree, including Shift, AltGr and dead keys. */
export function importHost(from: CompiledLayout, to: CompiledLayout, warn: (loss: string) => void) {
  const source = from.hostLocale;
  const target = to.hostLocale;
  const caps = source !== target && source !== 'symbols' ? capsModes([from, to]) : [];
  // Which press identities collapse to each literal output? A trigger written
  // as "1" never followed N1 on a keycode host, even though N1 types 1.
  const identity = (s: string) => (target === 'symbols' ? s.toLowerCase() : s);
  const byOutput = new Map<string, Set<string>>();
  const branches: (() => void)[] = [];
  // A host dead key records its keycode even though it emits no text. A
  // literal dead key leaves the earlier press visible to any adaptive rule.
  const exposedBy = new Set<string>();
  const affected = new Set<string>();
  function converted(code: string, symbol: string) {
    if (!symbol) return;
    const key = identity(symbol);
    const codes = byOutput.get(key) ?? new Set<string>();
    codes.add(code);
    byOutput.set(key, codes);
  }

  function unchanged(code: string, outputs: Outputs) {
    const dest = target !== 'symbols' && keycodeOutputs(target, code);
    return dest && outputs.every((o, i) => sameOutput(o, dest[i]));
  }

  function keypress(key: Extract<Binding, { kind: 'kp' }>, where: string): Binding {
    if (source === target || key.keycode === undefined) return key;
    const { keycode, ...literal } = key;
    if (source === 'symbols') return literal;
    const outputs = keycodeOutputs(source, keycode);
    const context = `${where} (${keycode}, ${source} → ${target})`;
    if (!outputs) {
      exposedBy.add(`${where} ${keycode} (untranslated)`);
      warn(`${context} has no known translation. It will type nothing.`);
      return { kind: 'none' };
    }
    if (unchanged(keycode, outputs)) return key;
    for (const output of outputs) converted(keycode, output.symbol);
    const [plain, shifted, alt, altShift] = outputs;
    if (plain.deadKey || shifted.deadKey) {
      const dead = [plain.deadKey, shifted.deadKey && `${shifted.deadKey} with shift`].filter(
        Boolean,
      );
      exposedBy.add(`${where} ${keycode} (dead key ${dead.join(', ')})`);
    }
    const { tag } = key;
    if (tag && outputs.some((o) => o.deadKey)) {
      warn(
        `${context} loses the tag “${tag}” on its dead key because dead keys cannot carry tags.`,
      );
    }
    // Held modifiers also select a mod morph. Caps Word alone affects a
    // host keycode directly, but never selects the literal copy's AltGr branch.
    for (const { shift, altGr } of caps) {
      for (const heldAlt of [false, true]) {
        if (heldAlt && sameOutput(plain, alt) && sameOutput(shifted, altShift)) continue;
        const base = heldAlt ? alt : plain;
        const upper = heldAlt ? altShift : shifted;
        const original = altGr && !heldAlt ? (shift ? altShift : alt) : shift ? upper : base;
        const converted = shift && /^\p{L}$/u.test(base.symbol) ? upper : base;
        if (!sameOutput(original, converted)) {
          warn(
            `${context} with Caps Word${heldAlt ? ' and AltGr' : ''} changes from “${outputName(original)}” to “${outputName(converted)}” because the copy uses literal symbols.`,
          );
        }
      }
    }
    const normal = pair(plain, shifted, tag);
    if (!sameOutput(alt, plain) || !sameOutput(altShift, shifted)) {
      return {
        kind: 'mod_morph',
        mods: ['RALT'],
        default: normal,
        morphed: pair(alt, altShift, tag),
      };
    }
    return normal;
  }

  // A literal press leaves the typed symbol as its identity. Match both shifted and
  // unshifted forms, and make the loss of the original key's identity explicit.
  function observe(b: Binding, where: string) {
    if (source === target) return;
    if (b.kind === 'sentence_space') {
      if (target === 'symbols') converted('SPACE', ' ');
      if (source === 'symbols') converted(' ', 'SPACE');
    }
    if (b.kind === 'adaptive') branches.push(() => adapt(b, where));
  }

  function adapt(b: Extract<Binding, { kind: 'adaptive' }>, where: string) {
    for (const [i, trigger] of (b.triggers ?? []).entries()) {
      if (!trigger.afterAny?.length) continue;
      const branch = `${where} adaptive branch ${i + 1}`;
      if (exposedBy.size) affected.add(`${branch} after ${trigger.afterAny.join(' or ')}`);
      const previous = new Set(trigger.afterAny);
      const keys = new Set<string>();
      for (const code of previous) {
        const variants = [code.toLowerCase(), code.toUpperCase()].filter(
          (v) => !previous.has(v) && v.toLowerCase() === code.toLowerCase(),
        );
        if (source === 'symbols') {
          keys.add(code);
          for (const variant of variants) {
            keys.add(variant);
            warn(
              `${branch} after “${code}” also matches “${variant}” in Fold mode because ${target} checks the same keycodes in both modes.`,
            );
          }
          if (code === ' ' && byOutput.has('SPACE')) keys.add('SPACE');
          continue;
        }
        const outputs = keycodeOutputs(source, code);
        if (!outputs || unchanged(code, outputs)) {
          keys.add(code);
          if (target === 'symbols') {
            for (const variant of variants)
              warn(
                `${branch} after “${code}” also matches “${variant}” because symbols ignore case outside Fold mode.`,
              );
          }
          continue;
        }
        const symbols = new Set(outputs.map((o) => o.symbol).filter(Boolean));
        for (const symbol of symbols) keys.add(symbol);
        if (!symbols.size) keys.add(code); // Never turn a dead key condition into a tag-only match.
        const match = [...symbols].map((s) => (s === ' ' ? 'space' : `“${s}”`)).join(' or ');
        const change = match ? `matches ${match} from any key` : 'cannot follow the copied key';
        const dead = outputs.some((o) => o.deadKey) ? ' A dead key leaves no symbol to match.' : '';
        warn(`${branch} after ${code} now ${change} because the copy uses symbols.${dead}`);
      }
      for (const key of keys) {
        for (const original of byOutput.get(identity(key)) ?? []) {
          if (previous.has(original)) continue;
          if (
            source !== 'symbols' &&
            !b.strictModifiers &&
            trigger.afterAny.some((k) => original.endsWith(`(${k})`))
          )
            continue;
          const press = original === ' ' ? 'a sentence space' : original;
          warn(
            `${branch} after “${key}” also matches ${press} because the copy records that press as “${key}”.`,
          );
        }
      }
      trigger.afterAny = [...keys];
    }
  }

  // A later layer or combo can supply the previous press for an earlier rule.
  function finish() {
    for (const adaptBranch of branches) adaptBranch();
    if (affected.size) {
      warn(
        `${[...affected].join(', ')} can match differently after ${[...exposedBy].join(', ')}. These presses leave the previous key visible to adaptive rules instead of recording their own keycode.`,
      );
    }
  }
  return { keypress, observe, finish };
}
