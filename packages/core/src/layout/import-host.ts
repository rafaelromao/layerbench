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
      warn(`${context} has no known translation. It will type nothing.`);
      return { kind: 'none' };
    }
    if (unchanged(keycode, outputs)) return key;
    const [plain, shifted, alt, altShift] = outputs;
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
  function adaptive(b: Extract<Binding, { kind: 'adaptive' }>, where: string) {
    if (source === target) return;
    for (const [i, trigger] of (b.triggers ?? []).entries()) {
      if (!trigger.afterAny?.length) continue;
      const branch = `${where} adaptive branch ${i + 1}`;
      const keys = new Set<string>();
      for (const code of trigger.afterAny) {
        if (source === 'symbols') {
          keys.add(code);
          keys.add(code.toLowerCase());
          keys.add(code.toUpperCase());
          if (code === ' ') keys.add('SPACE');
          continue;
        }
        const outputs = keycodeOutputs(source, code);
        if (!outputs || unchanged(code, outputs)) {
          keys.add(code);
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
      trigger.afterAny = [...keys];
    }
  }

  return { keypress, adaptive };
}
