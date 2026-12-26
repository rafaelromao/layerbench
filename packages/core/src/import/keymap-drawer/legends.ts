import { parseKeycode, translateKeycode } from '../../host/locale.js';
import { BADGE } from '../../layout/labels.js';
import type { Binding, Mod } from '../../layout/types.js';
import { lookUp } from './reading.js';
import type { KdKey } from './types.js';

// ------------------------------------------------------------------ legends to bindings

const MOD_NAMES: Record<string, Mod> = {
  LSHFT: 'LSHIFT',
  LSHIFT: 'LSHIFT',
  LSFT: 'LSHIFT',
  LEFT_SHIFT: 'LSHIFT',
  SHIFT: 'LSHIFT',
  SHFT: 'LSHIFT',
  '⇧': 'LSHIFT',
  RSHFT: 'RSHIFT',
  RSHIFT: 'RSHIFT',
  RSFT: 'RSHIFT',
  RIGHT_SHIFT: 'RSHIFT',
  LCTRL: 'LCTRL',
  LCTL: 'LCTRL',
  LEFT_CONTROL: 'LCTRL',
  CTRL: 'LCTRL',
  CTL: 'LCTRL',
  CONTROL: 'LCTRL',
  '⌃': 'LCTRL',
  RCTRL: 'RCTRL',
  RCTL: 'RCTRL',
  RIGHT_CONTROL: 'RCTRL',
  LALT: 'LALT',
  LEFT_ALT: 'LALT',
  ALT: 'LALT',
  LOPT: 'LALT',
  OPT: 'LALT',
  OPTION: 'LALT',
  '⌥': 'LALT',
  RALT: 'RALT',
  RIGHT_ALT: 'RALT',
  ROPT: 'RALT',
  ALTGR: 'RALT',
  LGUI: 'LGUI',
  LEFT_GUI: 'LGUI',
  GUI: 'LGUI',
  LCMD: 'LGUI',
  CMD: 'LGUI',
  COMMAND: 'LGUI',
  LWIN: 'LGUI',
  WIN: 'LGUI',
  SUPER: 'LGUI',
  META: 'LGUI',
  LMETA: 'LGUI',
  '⌘': 'LGUI',
  RGUI: 'RGUI',
  RIGHT_GUI: 'RGUI',
  RCMD: 'RGUI',
  RWIN: 'RGUI',
};

/** The ZMK spelling written back for each modifier, the one `keymap parse` writes. */
export const MOD_LEGEND: Record<Mod, string> = {
  LSHIFT: 'LSHFT',
  RSHIFT: 'RSHFT',
  LCTRL: 'LCTRL',
  RCTRL: 'RCTRL',
  LALT: 'LALT',
  RALT: 'RALT',
  LGUI: 'LGUI',
  RGUI: 'RGUI',
};

/** ZMK's modifier functions, each holding its modifier with what it wraps: `LS(LGUI)`. */
const MOD_FUNCTION: Record<Mod, string> = {
  LSHIFT: 'LS',
  RSHIFT: 'RS',
  LCTRL: 'LC',
  RCTRL: 'RC',
  LALT: 'LA',
  RALT: 'RA',
  LGUI: 'LG',
  RGUI: 'RG',
};
const FUNCTION_MOD = Object.fromEntries(
  Object.entries(MOD_FUNCTION).map(([mod, fn]) => [fn, mod as Mod]),
) as Record<string, Mod>;

/** A held modifier's legend, as ZMK writes it: its own name, wrapped in those held with it. */
export function heldModsLegend(b: { mod: Mod; also?: Mod[] }): string {
  return (b.also ?? []).reduceRight(
    (inner, m) => `${MOD_FUNCTION[m]}(${inner})`,
    MOD_LEGEND[b.mod],
  );
}

/** The modifiers a hold's legend holds: `LGUI`, or `LS(LGUI)` for Gui held with Shift. */
function heldModsOf(legend: string): { mod: Mod; also?: Mod[] } | undefined {
  const also: Mod[] = [];
  let inner = legend.trim();
  for (let m = /^([LR][SCAG])\((.+)\)$/.exec(inner); m; m = /^([LR][SCAG])\((.+)\)$/.exec(inner)) {
    const wrapping = lookUp(FUNCTION_MOD, m[1]);
    if (!wrapping) return undefined;
    also.push(wrapping);
    inner = m[2];
  }
  const mod = modOf(inner);
  if (!mod) return undefined;
  return also.length ? { mod, also } : { mod };
}

/** QMK's short names, for the ZMK ones the host tables know. */
const QMK_NAMES: Record<string, string> = {
  SCLN: 'SEMI',
  QUOT: 'SQT',
  COMM: 'COMMA',
  SLSH: 'FSLH',
  MINS: 'MINUS',
  EQL: 'EQUAL',
  LBRC: 'LBKT',
  RBRC: 'RBKT',
  BSLS: 'BSLH',
  GRV: 'GRAVE',
  SPC: 'SPACE',
};

const SPACE_NAMES = new Set(['␣', '⎵', 'SPACE', 'SPC', 'KC_SPC', 'KC_SPACE']);
const CAPS_WORD_NAMES = new Set(['CAPS_WORD', 'CAPSWORD', 'CAPS WORD', 'CW', 'CAPS_WRD']);
const REPEAT_NAMES = new Set([
  'REPEAT',
  'REP',
  'KEY_REPEAT',
  'REPEAT KEY',
  'RPT',
  'QK_REP',
  '⟳',
  '↻',
]);
/**
 * Legends a drawing writes as keymap-drawer glyphs (`$$mdi:apple-keyboard-shift$$`), by the name
 * between the `$$`, as the legend a keymap would show for the same key. Only glyphs that stand for
 * a key or a modifier are read; any other is a picture, and stays unread.
 */
const GLYPH_LEGENDS: Record<string, string> = {
  'mdi:apple-keyboard-control': 'LCTRL',
  'mdi:apple-keyboard-option': 'LALT',
  'mdi:apple-keyboard-shift': 'LSHFT',
  'mdi:apple-keyboard-command': 'LGUI',
  'mdi:repeat': 'REPEAT',
  'mdi:keyboard-space': 'SPACE',
  // A glyph a drawing defines for itself, named for what it draws: Shift and Command together.
  shift_command: 'LS(LGUI)',
};

function glyphLegend(legend: string): string {
  const name = /^\$\$(.+)\$\$$/.exec(legend.trim())?.[1];
  return (name && lookUp(GLYPH_LEGENDS, name)) || legend;
}

/** The accent each character a drawing names a dead key by stands for: `dead "` is a diaeresis. */
const DEAD_KEY_ACCENTS: Record<string, string> = {
  '"': '¨',
  "'": '´',
  '`': '`',
  '^': '^',
  '~': '~',
  '¨': '¨',
  '´': '´',
};

/**
 * A hold that moves the cursor before typing, drawn with an arrow and what it types: `⇥ {` jumps to
 * the end of the line, `→ ,` steps past the cursor. That is editing, which the analysis does not
 * simulate: the key keeps its tap.
 */
const CURSOR_HOLD = /^[⇥→]\s*\S/u;

const TRANS_LEGENDS = new Set(['▽', '▼', 'TRANS', '_______', 'KC_TRNS']);
export const TRANSPARENT: Binding = { kind: 'trans' };
const NOTHING: Binding = { kind: 'none' };
export const STICKY_WORDS = new Set(['sticky', 'one-shot', 'oneshot', 'one shot', 'os', '1×']);
/** The other words under a layer's name that say how it comes on: a toggle, a switch, auto. */
const LAYER_WORDS = new Set(['toggle', 'to', 'switch', 'auto']);

/**
 * Keys every keyboard has that type no text — editing, navigation, function and lock keys — in
 * the spellings of ZMK's and QMK's keycode lists (https://zmk.dev/docs/keymaps/list-of-keycodes,
 * https://docs.qmk.fm/keycodes_basic), with or without `KC_`, and the glyphs drawings use for them.
 * The simulator does not model them, so they are left unset, but they are read, not guessed.
 */
const NAMED_KEY =
  /^(?:KC_)?(?:ESC|ESCAPE|TAB|ENTER|ENT|RET|RETURN|BSPC|BKSP|BACKSPACE|DEL|DELETE|INS|INSERT|HOME|END|PG ?UP|PG_UP|PGUP|PAGE_UP|PG ?DN|PG_DN|PGDN|PAGE_DOWN|LEFT|RIGHT|UP|DOWN|[LRUD]ARW|(?:LEFT|RIGHT|UP|DOWN)_ARROW|CAPS|CAPSLOCK|CAPS_LOCK|CLCK|PSCRN|PSCR|PRINTSCREEN|PRINT_SCREEN|SLCK|SCRL|SCROLLLOCK|SCROLL_LOCK|PAUSE|PAUSE_BREAK|NLCK|NUMLOCK|NUM_LOCK|APP|K_APP|MENU|K_MENU|F(?:[1-9]|1[0-9]|2[0-4]))$/;
const NAMED_KEY_GLYPHS = new Set([
  '←',
  '→',
  '↑',
  '↓',
  '⇥',
  '⏎',
  '↵',
  '⌫',
  '⌦',
  '⎋',
  '⇞',
  '⇟',
  '⇱',
  '⇲',
  '⇪',
]);
/** A shortcut, a key pressed with Control, Alt or Command the way ZMK writes it: `LC(Z)`, `LG(LS(Z))`. */
const SHORTCUT = /^[LR][SCAG]\(.+\)$/;

function isNamedKey(legend: string): boolean {
  const t = legend.trim();
  return NAMED_KEY_GLYPHS.has(t) || NAMED_KEY.test(t.toUpperCase()) || SHORTCUT.test(t);
}

function modOf(legend: string): Mod | undefined {
  return lookUp(MOD_NAMES, legend) ?? lookUp(MOD_NAMES, legend.toUpperCase());
}

/** A legend read as the text a key types, where it is one. */
export function symbolOf(legend: string): { symbol: string; shifted?: string } | null {
  const t = legend.trim();
  // An adaptive key or a macro drawn only by its mark says what it is, not what it types.
  if (t === '' || NAMED_KEY_GLYPHS.has(t) || t === BADGE.adaptive || t === BADGE.macro) {
    return null;
  }
  if (SPACE_NAMES.has(t.toUpperCase()) || SPACE_NAMES.has(t)) return { symbol: ' ' };
  const graphemes = [...t];
  if (graphemes.length === 1) {
    // A letter legend is drawn as a capital, the way a keycap is; the key types the letter.
    return /^[A-Z]$/.test(t) ? { symbol: t.toLowerCase() } : { symbol: t };
  }
  let name = t.toUpperCase().replace(/^KC_/, '');
  name = lookUp(QMK_NAMES, name) ?? name;
  const number = /^(?:NUMBER_|NUM_)?([0-9])$/.exec(name);
  if (number) name = `N${number[1]}`;
  // A chord with Control, Alt or Command is a shortcut, not text.
  if (parseKeycode(name).mods.some((m) => m !== 'LSHIFT' && m !== 'RSHIFT')) return null;
  const plain = translateKeycode('us', name);
  if (!plain || plain.deadKey || plain.symbol === '') return null;
  const shift = translateKeycode('us', name, ['LSHIFT']);
  const shifted = shift && !shift.deadKey ? shift.symbol : undefined;
  return shifted && shifted !== plain.symbol.toUpperCase()
    ? { symbol: plain.symbol, shifted }
    : { symbol: plain.symbol };
}

export interface LegendContext {
  /** Layer names as the file writes them, lower-cased, to the id each got — null if left out. */
  layers: Map<string, string | null>;
}

export type LegendReading =
  /** Nothing of its own: an upper layer falls through here. */
  { kind: 'transparent' } | { kind: 'binding'; binding: Binding; exact: boolean };

/** A tap legend as a binding a tap-hold can carry: a key press, a modifier, caps word, repeat. */
function tapBinding(k: KdKey): Binding | null {
  const tap = k.tap.trim();
  if (tap === '') return { kind: 'none' };
  // The mark LayerBench draws in a macro's corner: the legend is the text it types.
  if (k.tr.trim() === BADGE.macro && [...tap].length > 1) return { kind: 'macro', symbols: tap };
  const upper = tap.toUpperCase();
  if (CAPS_WORD_NAMES.has(upper)) return { kind: 'caps_word' };
  if (REPEAT_NAMES.has(upper) || REPEAT_NAMES.has(tap)) return { kind: 'key_repeat' };
  const mod = modOf(tap);
  if (mod) return { kind: 'mod', mod };
  // A dead key, as a drawing names one: `dead "`, the accent the next letter takes.
  const dead = /^dead\s+(\S)$/i.exec(tap);
  const accent = dead ? DEAD_KEY_ACCENTS[dead[1]] : undefined;
  if (accent) return { kind: 'dead_key', diacritic: accent };
  const symbol = symbolOf(tap);
  if (!symbol) return null;
  const shifted = [...k.shifted.trim()].length === 1 ? k.shifted.trim() : symbol.shifted;
  return shifted !== undefined && shifted !== symbol.symbol.toUpperCase()
    ? { kind: 'kp', symbol: symbol.symbol, shifted }
    : { kind: 'kp', symbol: symbol.symbol };
}

/**
 * What a key's legends mean, as far as they say, as the key would be made in the editor. A key the
 * analysis does not simulate (Escape, an arrow, a shortcut, a legend it cannot read) is
 * transparent, and under a hold a tap of nothing, as a key left unset is. A layer left out is
 * named nowhere: what reaches it goes, and the key keeps the rest of what it does. `exact` is
 * false when the reading is a guess the legends leave open, or a legend it could not read.
 */
export function readLegend(source: KdKey, ctx: LegendContext): LegendReading {
  // A glyph is read as the legend it stands for.
  const k: KdKey = { ...source, tap: glyphLegend(source.tap), hold: glyphLegend(source.hold) };
  const tap = k.tap.trim();
  const hold = k.hold.trim();
  if (k.type === 'trans' || k.type === 'held' || TRANS_LEGENDS.has(tap.toUpperCase())) {
    return { kind: 'transparent' };
  }
  if (tap === '' && hold === '') return { kind: 'binding', binding: NOTHING, exact: true };

  // An empty legend names no layer, even where a file has a layer with no name.
  const layerOf = (name: string) => (name === '' ? undefined : ctx.layers.get(name.toLowerCase()));
  const tapLayer = layerOf(tap);
  const holdWord = hold.toLowerCase();
  const exact = (binding: Binding): LegendReading => ({ kind: 'binding', binding, exact: true });
  const unread: LegendReading = { kind: 'binding', binding: TRANSPARENT, exact: false };
  // The key without its hold: what is left when the hold goes.
  const tapAlone = (): Extract<LegendReading, { kind: 'binding' }> | null => {
    const alone = readLegend({ ...k, hold: '' }, ctx);
    return alone.kind === 'binding' && alone.binding.kind !== 'none' ? alone : null;
  };

  // Some drawings say how a key behaves in its shifted legend, above the tap. A one-shot goes there
  // as it goes under the tap: `sticky` over a layer's name or a modifier, the hold still its own.
  const word = k.shifted.trim().toLowerCase();
  if (STICKY_WORDS.has(word) && !STICKY_WORDS.has(holdWord)) {
    const oneShot = readLegend({ ...k, shifted: '', hold: 'sticky' }, ctx);
    if (hold === '' || oneShot.kind !== 'binding' || oneShot.binding.kind === 'trans') {
      return oneShot;
    }
    const holdLayer = layerOf(hold);
    const holdMods = heldModsOf(hold);
    // As the editor makes them: a layer held is a layer tap, any other hold a tap-hold.
    if (holdLayer || holdMods) {
      const binding: Binding = holdLayer
        ? { kind: 'lt', layer: holdLayer, tap: oneShot.binding }
        : {
            kind: 'hold_tap',
            tap: oneShot.binding,
            hold: { kind: 'mod', ...(holdMods as { mod: Mod }) },
          };
      return { kind: 'binding', binding, exact: oneShot.exact };
    }
    // A hold on a layer left out goes, the one-shot staying; any other hold goes, and is reported.
    return holdLayer === null ? oneShot : { ...oneShot, exact: false };
  }
  // `auto-sticky`: the key types its tap, and the layer in its hold is on for the next key.
  if (word === 'auto-sticky') {
    const armed = layerOf(hold);
    if (armed && tap !== '') {
      return exact({ kind: 'macro', symbols: tap, then: [{ kind: 'sl', layer: armed }] });
    }
    return readLegend({ ...k, shifted: '' }, ctx);
  }
  // `magic` over `h|v`: an adaptive key, typing the first after anything but a vowel. What it types
  // after the others has no field, so the key types its default, and is reported.
  if (word === 'magic' && tap.includes('|')) {
    const read = readLegend({ ...k, tap: tap.split('|')[0].trim(), shifted: '' }, ctx);
    return read.kind === 'binding' ? { ...read, exact: false } : read;
  }

  if (tapLayer === null) {
    const holdLayer = layerOf(hold);
    const holdMods = heldModsOf(hold);
    if (holdLayer) return exact({ kind: 'lt', layer: holdLayer, tap: NOTHING });
    if (holdMods)
      return exact({ kind: 'hold_tap', tap: NOTHING, hold: { kind: 'mod', ...holdMods } });
    // How the layer comes on goes with it; any other hold it cannot read is reported.
    const howOn = hold === '' || STICKY_WORDS.has(holdWord) || LAYER_WORDS.has(holdWord);
    return howOn || holdLayer === null ? exact(TRANSPARENT) : unread;
  }
  if (layerOf(hold) === null) return tapAlone() ?? exact(TRANSPARENT);
  if (STICKY_WORDS.has(holdWord)) {
    if (tapLayer) return exact({ kind: 'sl', layer: tapLayer });
    const mod = modOf(tap);
    if (mod) return exact({ kind: 'sk', mod });
    return unread;
  }
  if (tapLayer) {
    if (hold === '') return exact({ kind: 'mo', layer: tapLayer });
    if (holdWord === 'toggle') return exact({ kind: 'tog', layer: tapLayer });
    if (holdWord === 'to' || holdWord === 'switch') return exact({ kind: 'to', layer: tapLayer });
    if (holdWord === 'auto') return exact({ kind: 'auto_layer', layer: tapLayer });
  }
  if (hold !== '') {
    const holdLayer = layerOf(hold);
    const holdMod = heldModsOf(hold);
    // A hold that moves the cursor is editing: it goes, and the tap stays, read.
    if (!holdLayer && !holdMod && CURSOR_HOLD.test(hold)) return tapAlone() ?? exact(TRANSPARENT);
    // A hold it cannot read goes, and the key is reported; a tap it reads stays.
    if (!holdLayer && !holdMod) {
      const alone = tapAlone();
      return alone ? { ...alone, exact: false } : unread;
    }
    // A tap the analysis does not simulate (Escape, Backspace) taps nothing, and the hold stays.
    const read = tapBinding(k);
    const tapped: Binding = read ?? NOTHING;
    const binding: Binding = holdLayer
      ? { kind: 'lt', layer: holdLayer, tap: tapped }
      : { kind: 'hold_tap', tap: tapped, hold: { kind: 'mod', ...(holdMod as { mod: Mod }) } };
    return { kind: 'binding', binding, exact: read !== null || isNamedKey(tap) };
  }
  const tapped = tapBinding(k);
  if (tapped) return exact(tapped);
  if (isNamedKey(tap)) return exact(TRANSPARENT);
  // Letters beyond ASCII, several of them, read as text a macro types: `ão`, `ões`. A word in
  // capitals, or in plain ASCII, is far likelier to be a key's name.
  if (
    [...tap].length > 1 &&
    /^\p{L}+$/u.test(tap) &&
    /[^\p{ASCII}]/u.test(tap) &&
    tap === tap.toLowerCase()
  ) {
    return exact({ kind: 'macro', symbols: tap });
  }
  return unread;
}
