import { getGeometryPreset } from '../geometry/presets.js';
import type { AdaptiveTrigger, Binding, ComboDef, Mod } from '../layout/types.js';
import { type ClassicDef, NOTHING, REPEAT, TRANSPARENT } from './classic.js';
import { type KeymapSource, sourceLayer } from './keymap-source.js';
import magicRomakKeymap from './keymaps/magic-romak.json';

/*
 * Layouts made for small boards: a letter on a thumb, letters on chords, adaptive and repeat keys,
 * boards under thirty keys; and the layouts whose authors' keymaps define layers past the letters. Each arrangement is copied from its author's own firmware or page,
 * its `link`; where a source left something out, the description says what.
 */

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
const macro = (symbols: string): Binding => ({ kind: 'macro', symbols });
const dead = (diacritic: string): Binding => ({ kind: 'dead_key', diacritic });
const after = (symbols: string, binding: Binding): AdaptiveTrigger => ({
  afterAny: symbols.split(''),
  binding,
});

/** Keys these layouts' firmware has that do what the analysis does not simulate: transparent. */
const COMMON = {
  bspc: TRANSPARENT,
  ret: TRANSPARENT,
  esc: TRANSPARENT,
  '∅': null,
} satisfies Record<string, Binding | null>;

/**
 * The Hands Down family's physical shift pairs: each mark and its shifted twin held on the same
 * physical key, as the author's keymaps do, so a pair the analysis types with Shift is authored on
 * the key, not left to the host's locale.
 */
const HD_SHIFT_PAIRS: Record<string, Binding | null> = {
  ...COMMON,
  '#': { kind: 'kp', symbol: '#', shifted: '$' },
  '.': { kind: 'kp', symbol: '.', shifted: ':' },
  '/': { kind: 'kp', symbol: '/', shifted: '*' },
  ',': { kind: 'kp', symbol: ',', shifted: ';' },
  '-': { kind: 'kp', symbol: '-', shifted: '+' },
  "'": { kind: 'kp', symbol: "'", shifted: '>' },
  '"': { kind: 'kp', symbol: '"', shifted: '<' },
};

/**
 * The family's shift pairs onto a layer `drawn` has already made into bindings: `drawn` writes each
 * token as a plain `kp`, which `bindingsOf` in `classic.ts` does not replace with `special` the way
 * it replaces a token, so the pairs are applied here, key by key, before the layer reaches the
 * layout. Entries that are not `kp` — the wildcard, `trans`, `none`, a macro — stay as they are,
 * and a `kp` whose symbol the pairs do not name stays a plain `kp`.
 */
function hdShiftPairs(byKey: Record<string, Binding>): Record<string, Binding> {
  const out: Record<string, Binding> = { ...byKey };
  for (const key of Object.keys(out)) {
    const binding = out[key];
    if (binding.kind !== 'kp' || binding.symbol === undefined || binding.shifted !== undefined)
      continue;
    const pair = HD_SHIFT_PAIRS[binding.symbol];
    if (pair) out[key] = pair;
  }
  return out;
}

/**
 * Pascal Getreuer's adaptive key, his "magic key", for Magic Sturdy (`getreuer.c`,
 * `get_alt_repeat_key_keycode_user`): the rules that type letters. His Vim rule for `n`, the code
 * snippets, and what the repeat key types after the adaptive key are left out.
 */
const STURDY_ADAPTIVE: Binding = {
  kind: 'adaptive',
  triggers: [
    after(' ', macro('the')),
    after('a', kp('o')),
    after('o', kp('a')),
    after('e', kp('u')),
    after('u', kp('e')),
    after('i', macro('on')),
    after('m', macro('ent')),
    after('q', macro('uen')),
    after('t', macro('ment')),
    after('cdgp', kp('y')),
    after('y', kp('p')),
    after('ls', kp('k')),
    after('r', kp('l')),
  ],
};

/**
 * Nordrassil's arcane key repeats a letter its own hand typed. After the other hand it is an
 * adaptive key whose outputs the author publishes only in a pastebin; that half is not modelled.
 */
function arcane(hand: string): Binding {
  return { kind: 'adaptive', triggers: [{ afterAny: hand.split(''), binding: REPEAT }] };
}
const NORDRASSIL_LEFT = "jyouhiea-./',;x";
const NORDRASSIL_RIGHT = 'qgnwkmdrspvzclfbt';

const HANDS_DOWN = 'https://github.com/moutis/HandsDown';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const without = (letters: string) => [...LETTERS].filter((c) => !letters.includes(c));

/**
 * Uno's two adaptive keys, as its page states them: `hm` types m after a vowel or a consonant
 * other than t s c p g w x, and h otherwise; `on` types n after e a o i u, and o otherwise.
 */
const UNO_HM: Binding = {
  kind: 'adaptive',
  default: kp('h'),
  triggers: [{ afterAny: without('tscpgwx'), binding: kp('m') }],
};
const UNO_ON: Binding = {
  kind: 'adaptive',
  default: kp('o'),
  triggers: [after('eaoiu', kp('n'))],
};

// ---------------------------------------------------------------- Magic Romak

const VOWELS = ['a', 'e', 'i', 'o', 'u', 'á', 'à', 'ã', 'â', 'é', 'ê', 'í', 'ó', 'õ', 'ô', 'ú'];

/**
 * The same press, tagged instead of arming a layer. The tag is what an adaptive branch matches on,
 * so the follow-ups live on the alt-repeat key itself rather than on a layer nobody visits.
 */
const ALPHA2_TAG = 'alpha2';
const taggedAccent = (symbol: string): Binding => ({
  kind: 'macro',
  symbols: symbol,
  tag: ALPHA2_TAG,
});

// ---------------------------------------------------------------- Alpha 1's thumbs

/**
 * The thumbs that reach the two layers from Alpha 1, as `ltn_num_spc` and `msl_sym_a2` do, and the
 * shift key. The space is the keymap's sentence space, which types a space and leaves a capital
 * after a sentence's end. The file draws these keys as a space, an Alpha 2 over Symbols and a
 * one-shot Shift, and the adaptive behaviour has no field there.
 */
const SPACE_OR_NUMBERS: Binding = {
  kind: 'hold_tap',
  tap: { kind: 'sentence_space' },
  hold: { kind: 'mo', layer: 'num' },
};
/**
 * Tapped, the keymap's `sentence_alpha2`: Alpha 2 for the next key, and while a sentence's capital
 * is pending, the shifted Alpha 2 it reaches with `lt_sft_a2`, here Shift with Alpha 2 for the next
 * key, so an accent that starts a sentence is a capital too.
 */
const ALPHA2_OR_SYMBOLS: Binding = {
  kind: 'hold_tap',
  tap: {
    kind: 'sentence_morph',
    default: { kind: 'sl', layer: 'alpha2' },
    pending: {
      kind: 'macro',
      steps: [{ kind: 'sk', mod: 'LSHIFT' }],
      then: [{ kind: 'sl', layer: 'alpha2' }],
    },
  },
  hold: { kind: 'mo', layer: 'sym' },
};

/**
 * The shift key: a one-shot Shift, and caps word when shift is pressed while a shift is on. Caps
 * word lets `_` and Backspace through.
 */
const SHIFT_OR_CAPS_WORD: Binding = {
  kind: 'mod_morph',
  mods: ['LSHIFT', 'RSHIFT'],
  default: { kind: 'sk', mod: 'LSHIFT' },
  morphed: { kind: 'caps_word', mods: ['LSHIFT'], continueList: ['_', 'Backspace'] },
};

/** An adaptive key: types `fallback`, or `afterVowel` when a vowel came just before it. */
const adaptiveKey = (fallback: string, afterVowel: string): Binding => ({
  kind: 'adaptive',
  default: kp(fallback),
  triggers: [{ afterAny: VOWELS, binding: kp(afterVowel) }],
});

/**
 * The alt repeat: repeats the key before it, unless a branch matches. Branches are tried from the
 * top, so the three that need the `alpha2` tag — a press from an accent or `qu`, never a plain
 * letter — come first: they do what the firmware's one-shot "alt repeat 2" layer does.
 */
const ALT_REPEAT: Binding = {
  kind: 'adaptive',
  default: { kind: 'key_repeat' },
  triggers: [
    {
      afterAny: ['á', 'à', 'ã', 'â', 'ó', 'õ', 'ô', 'é', 'ê'],
      afterTags: [ALPHA2_TAG],
      binding: kp('x'),
    },
    { afterAny: ['í'], afterTags: [ALPHA2_TAG], binding: kp('e') },
    { afterAny: ['u', 'ú'], afterTags: [ALPHA2_TAG], binding: taggedAccent('ê') },
    { afterAny: ['a'], binding: kp('h') },
    { afterAny: ['y'], binding: kp('d') },
    { afterAny: ['h'], binding: { kind: 'macro', symbols: 'ões' } },
    { afterAny: ['v', 'x', 'j'], binding: { kind: 'sl', layer: 'alpha2' } },
    { afterAny: ["'"], binding: kp('v') },
    { afterAny: ['I'], binding: kp("'") },
  ],
};

// ---------------------------------------------------------------- Magic Romak on the keymap's file

/**
 * What the importer reads from the keymap-drawer file of the author's keymap
 * (`keymaps/magic-romak.json`, written by `pnpm keymap`, kept equal to the import by
 * `magic-romak-source.test.ts`): Alpha 1, Alpha 2, the Ç extension, Numbers and Symbols, every key as
 * the file draws it, and the combos. Magic Romak is that, with what keymap-drawer has no field for
 * added below, and the test names each of those.
 */
const KEYMAP = magicRomakKeymap as unknown as KeymapSource;

function keymapLayer(id: string, change: (b: Record<string, Binding>) => Record<string, Binding>) {
  const { name, bindings } = sourceLayer(KEYMAP, id);
  return { id, name, byKey: change(bindings) };
}

/** The accents the keymap types as macros that tag the press, which the alt repeat follows. */
const ACCENTS = new Set(['á', 'à', 'ã', 'â', 'é', 'ê', 'í', 'ó', 'õ', 'ô', 'ú']);
const tagging = (b: Binding): Binding =>
  b.kind === 'kp' && b.symbol !== undefined && ACCENTS.has(b.symbol) ? taggedAccent(b.symbol) : b;

/** A hold-tap with another tap and the hold it has: the adaptive keys sit under the file's Gui. */
function withTap(b: Binding | undefined, tap: Binding): Binding {
  if (b?.kind !== 'hold_tap') throw new Error('Magic Romak: the keymap file draws no hold here');
  return { ...b, tap };
}

const tapOrHeld = (tap: string, held: string): Binding => ({
  kind: 'hold_tap',
  tap: kp(tap),
  hold: kp(held),
});

/**
 * What holding `º` types: the file draws `ª` as the hold of that combo, which the importer reads
 * as its tap only. The file gives `?` and `!` no hold, so Magic Romak has no `¿` or `¡`.
 */
const HELD_SYMBOLS: Record<string, string> = { º: 'ª' };

/**
 * The keymap's names for the combos that type accents and symbols, by their keys and the layer they
 * work on. The file gives none, and a name is what a typing path shows (`combo:grave`).
 */
const COMBO_NAMES = new Map<string, string>(
  (
    [
      ['RBM RBR', 'alpha1,num', 'semicolon'],
      ['RTI RTM', 'alpha2', 'minus'],
      ['LTM LTI', 'alpha2', 'diaeresis'],
      ['LHM LHI', 'alpha2', 'acute'],
      ['LBM LBR', 'alpha2', 'grave'],
      ['LHR LHM', 'alpha2', 'circumflex'],
      ['LBI LBM', 'alpha2', 'tilde'],
      ['RHI RHM', 'alpha2', 'question'],
      ['RBI RBM', 'alpha2', 'exclamation'],
      ['RBM RBR', 'alpha2', 'colon'],
      ['RHM RHR', 'alpha2', 'agrave'],
      ['RTI RTM RTR', 'sym', 'euro'],
      ['RBI RBM RBR', 'num', 'degree'],
      ['RHI RHM RHR', 'num', 'ordinal'],
    ] as const
  ).map(([keys, layers, name]) => [`${keys.split(' ').sort().join(' ')}|${layers}`, name]),
);

/**
 * The combos the author types with, by name: `;`, `à`, the dead keys, and `€`, `°` and `º` (`ª`
 * held). The others are on his keyboard, and the file draws them, but he reaches what they make
 * some other way (Alpha 2's keys for the letters, `-` `:` `?` `!`, and Symbols and Numbers for the
 * rest), so the analysis does not press them.
 */
const TYPING_COMBOS = new Set([
  'semicolon',
  'agrave',
  'diaeresis',
  'acute',
  'grave',
  'circumflex',
  'tilde',
  'euro',
  'degree',
  'ordinal',
]);

/**
 * The file's combos with the keymap's timeout, its holds and its names, and a `command` role on
 * those he does not type with.
 */
function keymapCombo(c: ComboDef): ComboDef {
  const b = c.binding;
  const held = b.kind === 'kp' && b.symbol !== undefined ? HELD_SYMBOLS[b.symbol] : undefined;
  const name = COMBO_NAMES.get(`${[...c.keys].sort().join(' ')}|${(c.layers ?? []).join(',')}`);
  return {
    ...c,
    id: name ?? c.id,
    binding: held ? tapOrHeld(b.kind === 'kp' ? (b.symbol as string) : '', held) : b,
    ...(name !== undefined && TYPING_COMBOS.has(name) ? {} : { role: 'command' as const }),
    timeoutMs: 30,
  };
}

// ---------------------------------------------------------------- Authors' layers

/*
 * The layouts below whose authors define layers past the letters bring those layers, on the keys
 * the board has. Each is copied from the author's keymap: what it
 * types, and the keys and combos that reach it. What the author put on keys the board lacks is left
 * out, as on the base layer, and so are the keys that type nothing the analysis counts (navigation,
 * functions, a modifier held on a layer's key), the holds that reach a layer that types nothing, a
 * toggle to a layer a hold reaches too, and a dead key the analysis composes nothing with. Nothing
 * is added: what the author's layers do not type, the layout does not type.
 */

/**
 * A layer as its author's keymap draws it, on the keys the board has: a line of tokens for each row
 * of the board that has keys, read left to right across both hands, then one for its thumbs, left
 * outer to inner and right inner to outer. `▽` lets the layer below show through and `∅` types
 * nothing; `space` types space, a token of `keys` is that key, and any other token is the one
 * character it types.
 */
function drawn(
  preset: string,
  lines: readonly string[],
  keys: Readonly<Record<string, Binding>> = {},
): Record<string, Binding> {
  const geometry = getGeometryPreset(preset);
  const rows = [...geometry.textRows.filter((r) => r.length > 0), geometry.textThumbs];
  if (lines.length !== rows.length)
    throw new Error(`${preset}: ${rows.length} lines, not ${lines.length}`);
  const out: Record<string, Binding> = { '*': { kind: 'none' } };
  lines.forEach((line, i) => {
    const tokens = line.trim().split(/\s+/);
    if (tokens.length !== rows[i].length)
      throw new Error(`${preset}: line ${i + 1} has ${tokens.length} keys, not ${rows[i].length}`);
    tokens.forEach((t, j) => {
      if (t === '∅') return;
      if (t !== '▽' && t !== 'space' && !(t in keys) && [...t].length !== 1)
        throw new Error(`${preset}: no key ${t}`);
      out[rows[i][j]] =
        t === '▽' ? { kind: 'trans' } : t === 'space' ? kp(' ') : (keys[t] ?? kp(t));
    });
  });
  return out;
}

/** A combo for typing: its keys by id, what it types, and the layers it types on (all if none). */
const chord = (id: string, keys: string, binding: Binding, layers?: string[]): ComboDef => ({
  id,
  keys: keys.split(' '),
  binding,
  ...(layers && { layers }),
});

/** Tapped, one binding; held, another. */
const tapHold = (tap: Binding, hold: Binding): Binding => ({ kind: 'hold_tap', tap, hold });

// ---------------------------------------------------------------- Magic Sturdy

/**
 * Pascal Getreuer's Symbols and Numbers for Magic Sturdy (`getreuer.c`), on the thirty-four keys:
 * Symbols held on `t` and `a`, Numbers on `n`. His board's outer columns and top row are past these
 * keys. `→` is his arrow key; his user name, a macro on Symbols' right outer thumb, is left out.
 */
/** The author gives the period a shifted twin of its own, `?`, on the key the period rests on. */
const STURDY_PERIOD: Binding = { kind: 'kp', symbol: '.', shifted: '?' };
const STURDY_SYMBOLS = drawn(
  '3x5+2',
  [
    '` < > - | ^ { } $ →',
    '! * / = & # ( ) ; "',
    "~ + [ ] % @ : , . '",
    '▽ ▽ ▽ ∅',
  ],
  { '.': STURDY_PERIOD },
);
const STURDY_NUMBERS = drawn(
  '3x5+2',
  [
    '/ 9 8 7 * ∅ ∅ [ ] ∅',
    '- 3 2 1 + ∅ ∅ e ∅ ∅',
    'x 6 5 4 % ∅ ∅ , . ∅',
    '▽ ▽ 0 ∅',
  ],
  { '.': STURDY_PERIOD },
);

/**
 * His home row mods, and Ctrl and Gui on the bottom row: the left modifiers on both hands, as the
 * analysis types a capital with the left Shift and the right Alt is AltGr. `d` holds his
 * navigation layer and `.` his window layer, which type nothing.
 */
const STURDY_MODS: Record<string, Mod> = {
  LHP: 'LALT',
  LHM: 'LSHIFT',
  LBP: 'LGUI',
  LBI: 'LCTRL',
  RHM: 'LSHIFT',
  RHP: 'LALT',
  RBI: 'LCTRL',
  RBP: 'LGUI',
};

/** His combos that type: `j k` a backslash, `, .` a semicolon, on the base layer. */
const STURDY_COMBOS: ComboDef[] = [
  chord('backslash', 'LBR LBM', kp('\\'), ['base']),
  chord('semicolon', 'RBM RBR', kp(';'), ['base']),
];

// Enthium is a document, `documents/enthium.json`, with its author's Numbers and Symbols.

// ---------------------------------------------------------------- Hands Down

/**
 * The layers Alan Reiser's keymap gives every Hands Down variation (`moutis_layers.h`): Symbols,
 * held on the space thumb; Numbers, beside the function keys, held on the Backspace thumb and on a
 * letter key (`,`, or `f` on Promethium); and a numpad, beside the navigation keys, held on the left
 * inner column's home key. On Symbols, `_` is on the space thumb that holds it, and `¡` and `¿` on
 * the thumbs of that hand, out of reach.
 */
/** Keypad usages have their own output under Shift, not the US punctuation fallback. */
const keypad = (symbol: string): Binding => ({ kind: 'kp', symbol, shifted: symbol });
const HD_KEYPAD = {
  psls: keypad('/'),
  peql: keypad('='),
  past: keypad('*'),
  ppls: keypad('+'),
  pmns: keypad('-'),
  pcmm: keypad(','),
  pdot: keypad('.'),
  p0: keypad('0'),
  p1: keypad('1'),
  p2: keypad('2'),
  p3: keypad('3'),
  p4: keypad('4'),
  p5: keypad('5'),
  p6: keypad('6'),
  p7: keypad('7'),
  p8: keypad('8'),
  p9: keypad('9'),
};
const HD_SYMBOLS = drawn(
  '3x5+2',
  ['z q ¶ † ‡ ¢ $ € £ ¥', '§ { ( [ • psls peql past ppls pmns', '° } ) ] · ^ | & < >', '∅ ∅ ∅ ∅'],
  HD_KEYPAD,
);
const HD_NUMBERS = hdShiftPairs(
  drawn(
    '3x5+2',
    ['∅ ∅ ∅ ∅ ∅ / 7 8 9 -', '∅ ∅ ∅ ∅ ∅ * 1 2 3 ppls', '∅ ∅ ∅ ∅ ∅ , 4 5 6 =', '; ∅ 0 .'],
    HD_KEYPAD,
  ),
);
const HD_NUMPAD = drawn(
  '3x5+2',
  [
    '∅ ∅ ∅ ∅ ∅ psls p7 p8 p9 pmns',
    '∅ ∅ ∅ ∅ ∅ past p4 p5 p6 ppls',
    '∅ ∅ space ∅ ∅ pcmm p1 p2 p3 peql',
    '∅ ∅ p0 pdot',
  ],
  HD_KEYPAD,
);
const HD_LAYERS: NonNullable<ClassicDef['layers']> = [
  { id: 'sym', name: 'Symbols', byKey: HD_SYMBOLS },
  { id: 'num', name: 'Numbers', byKey: HD_NUMBERS },
  { id: 'numpad', name: 'Numpad', byKey: HD_NUMPAD },
];

/** Ctrl, Alt, Gui and Shift from each pinky in, the left modifiers on both hands. */
const HD_MODS: Record<string, Mod> = {
  LHP: 'LCTRL',
  LHR: 'LALT',
  LHM: 'LGUI',
  LHI: 'LSHIFT',
  RHI: 'LSHIFT',
  RHM: 'LGUI',
  RHR: 'LALT',
  RHP: 'LCTRL',
};

/**
 * His combos that type symbols and accents, where every variation has them (`moutis_combo_def.c`):
 * on the base layer the marks that have no key, some held for a second one, and the dead keys, held
 * for the letter each most often makes; on the numpad, pairs of digits held for a symbol. Tapped,
 * those type their two digits, as pressing them one after the other does. The macron, ring and
 * cedilla dead keys type nothing when tapped, as the analysis composes no letter with them, and
 * their letter when held. The combos that type letters, words and commands are left out.
 */
const HD_BASE_COMBOS: ComboDef[] = [
  chord('ndash', 'RBC RBI', tapHold(kp('–'), kp('—')), ['base']),
  chord('tilde', 'RBC RBM', kp('~'), ['base']),
  chord('underscore', 'RBI RBR', kp('_'), ['base']),
  chord('equal', 'RBM RBR', tapHold(kp('='), kp('%')), ['base']),
  chord('semicolon', 'RHC RHI', kp(';'), ['base']),
  chord('colon', 'RTI RTR', tapHold(kp(':'), kp('…')), ['base']),
  chord('exclamation', 'RTI RTM', kp('!'), ['base']),
  chord('question', 'RTM RTR', kp('?'), ['base']),
  chord('dollar', 'RTM RTP', kp('$'), ['base']),
  chord('backtick', 'RTR RTP', kp('`'), ['base']),
  chord('section', 'RTC RTM', kp('§'), ['base']),
  chord('at', 'RTC RTI', tapHold(kp('@'), kp('№')), ['base']),
  chord('diaeresis', 'RBI RBM', tapHold(dead('¨'), kp('ü')), ['base']),
  chord('dead-tilde', 'LTP LTC', tapHold(dead('~'), kp('ñ')), ['base']),
  chord('acute', 'RHI RHM', tapHold(dead('´'), kp('é')), ['base']),
  chord('grave', 'RHM RHR', tapHold(dead('`'), kp('è')), ['base']),
  chord('circumflex', 'RHI RHR', tapHold(dead('^'), kp('ê')), ['base']),
  // The cedilla, ring and macron dead keys compose nothing here; held, they type their letter.
  chord('cedilla', 'LHP LHM', tapHold({ kind: 'none' }, kp('ç')), ['base']),
  chord('ring', 'RHI RHP', tapHold({ kind: 'none' }, kp('å')), ['base']),
  chord('macron', 'RHM RHP', tapHold({ kind: 'none' }, kp('ō')), ['base']),
  chord('oe', 'RHM RBM', tapHold(macro('œu'), kp('œ')), ['base']),
  chord('ae', 'RHI RBI', kp('æ'), ['base']),
];
const HD_COMBOS: ComboDef[] = [
  ...HD_BASE_COMBOS,
  ...(
    [
      ['RHI RHM', '('],
      ['RHM RHR', ')'],
      ['RHI RHR', ':'],
      ['RHR RHP', '%'],
      ['RHM RHP', '°'],
      ['RHI RHP', '±'],
      ['RTC RTI', '¥'],
      ['RTI RTM', '$'],
      ['RTI RTR', '¢'],
      ['RTM RTR', '€'],
      ['RTR RTP', '£'],
      ['RTI RTP', '÷'],
      ['RBI RBM', '–'],
      ['RBI RBR', '~'],
      ['RBM RBR', '…'],
      ['RBI RBP', '≠'],
    ] as const
  ).map(([keys, symbol]) =>
    chord(`numpad-${symbol}`, keys, tapHold({ kind: 'none' }, kp(symbol)), ['numpad']),
  ),
];

// ---------------------------------------------------------------- T-34

/**
 * Jonas Hietala's num word: a layer that stays on while the next keys type digits and the marks
 * around them, as `auto_layer` does (it also goes on through letters, which his does not).
 */
const NUM_WORD: Binding = {
  kind: 'auto_layer',
  layer: 'num',
  continueList: [...'0123456789', '%', ',', '.', '/', '-', '*', '+', ':', '=', '_'],
};

/**
 * His layers (`keymap.c`): Numbers, on while a num word lasts; Symbols, held from two combos; the
 * one-shot Specials, with his dead keys, quotes and arrows; and Swedish, toggled. `~` `^` `` ` `` on
 * Symbols type themselves, and Numbers' `G` is the capital.
 */
const T34_NUMBERS = drawn(
  '3x5+2',
  ['j + * ! p x ▽ @u ⟲ ▽', '6 4 0 2 k ▽ 3 1 5 7', ', ▽ G 8 ▽ / 9 ( ) _', '▽ space cancel ▽'],
  { '@u': macro('@u'), '⟲': REPEAT, cancel: NUM_WORD },
);
const T34_SYMBOLS = drawn(
  '3x5+2',
  ['~ + * ! ∅ ∅ # @ ^ .', '| { } - \\ ` ? [ ] ⟲', ', < > % ∅ / & ( ) _', '▽ ▽ ∅ ▽'],
  { '⟲': REPEAT },
);
const T34_SPECIALS = drawn(
  '3x5+2',
  ['d~ ‘ ▽ ’ ▽ ▽ ▽ ▽ d^ d¨', '▽ “ ▽ ” d´ d` ← ↓ ↑ →', '▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽', '∅ ▽ ▽ ∅'],
  {
    'd~': dead('~'),
    'd^': dead('^'),
    'd¨': dead('¨'),
    'd´': dead('´'),
    'd`': dead('`'),
  },
);
const T34_SWEDISH = drawn('3x5+2', [
  '▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽',
  '▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽ ▽',
  '▽ ▽ ▽ ▽ ▽ ▽ ▽ å ä ö',
  '▽ ▽ ▽ ▽',
]);

/**
 * His combos that type (`combos.def`), which fire on every layer: marks and strings on the letters,
 * the digits and symbols with a thumb, the Swedish letters, the num word, the two that hold Symbols
 * and the one that toggles Swedish.
 */
const T34_COMBOS: ComboDef[] = [
  chord('shift-left', 'LBI LBC', { kind: 'sk', mod: 'LSHIFT' }),
  chord('shift-right', 'RBC RBI', { kind: 'sk', mod: 'LSHIFT' }),
  chord('equal', 'RTI RTM', kp('=')),
  chord('double-quote', 'LHR LHI', kp('"')),
  chord('quote', 'RHI RHR', kp("'")),
  chord('semicolon', 'LHM LBI', kp(';')),
  chord('dollar', 'RBM RBR', kp('$')),
  chord('interpolation', 'RTC RTI', macro('#{}')),
  chord('left-arrow', 'LTM LHM', macro('<-')),
  chord('less-equal', 'LTI LHI', macro('<=')),
  chord('fat-arrow', 'RTI RHI', macro('=>')),
  chord('right-arrow', 'RTM RHM', macro('->')),
  chord('pipe-to', 'RTR RHR', macro('|>')),
  chord('greater-equal', 'LHI LBI', macro('>=')),
  chord('https', 'L0 RBC', macro('https://')),
  chord('colon', 'RHI RHM', tapHold(kp(':'), { kind: 'mo', layer: 'sym' })),
  // Escape tapped, which the analysis does not simulate; Symbols held.
  chord('escape', 'LHM LHI', tapHold(NOTHING, { kind: 'mo', layer: 'sym' })),
  chord('num-word', 'L0 R0', NUM_WORD),
  chord('swedish', 'RBI RBM RBR', { kind: 'tog', layer: 'swe' }),
  chord('e-acute', 'R0 LHC', kp('é')),
  ...(
    [
      ['R0 LHP', '6'],
      ['R0 LHR', '4'],
      ['R0 LHM', '0'],
      ['R0 LHI', '2'],
      ['R0 LBI', '8'],
      ['L0 RBI', '9'],
      ['L0 RHI', '3'],
      ['L0 RHM', '1'],
      ['L0 RHR', '5'],
      ['L0 RHP', '7'],
      ['L0 LTP', '~'],
      ['L0 LTR', '+'],
      ['L0 LTM', '*'],
      ['L0 LTI', '!'],
      ['R0 RTI', '#'],
      ['R0 RTM', '@'],
      ['R0 RTR', '^'],
      ['L0 LHP', '|'],
      ['L0 LHR', '{'],
      ['L0 LHM', '}'],
      ['L0 LHI', '-'],
      ['L0 LHC', '\\'],
      ['R0 RHC', '`'],
      ['R0 RHI', '?'],
      ['R0 RHM', '['],
      ['R0 RHR', ']'],
      ['L0 LBR', '<'],
      ['L0 LBM', '>'],
      ['L0 LBI', '%'],
      ['R0 RBI', '&'],
      ['R0 RBM', '('],
      ['R0 RBR', ')'],
      ['R0 RBP', '_'],
      ['L0 RBM', 'å'],
      ['L0 RBR', 'ä'],
      ['L0 RBP', 'ö'],
    ] as const
  ).map(([keys, symbol]) => chord(`thumb-${symbol}`, keys, kp(symbol))),
];

// ---------------------------------------------------------------- RSTHD

/**
 * The SPECIAL layer of xsznix's ErgoDox keymap (`keymap.c`), on the forty-two keys: `<` `>` and
 * the brackets on the left hand's top row, `:` `{` `}` on the right's, the marks of the number row
 * on both home rows, and `~` `_` `"` `|` and `?` `+` on the bottom row. His Alt-Backspace keys type
 * nothing the analysis counts. His board's number row is past these keys. The right thumb is busy
 * holding the layer.
 */
const RSTHD_SYMBOLS = drawn('3x6+3', [
  '▽ < > [ ] ∅ ∅ : ▽ { } ▽',
  '▽ ! @ # $ % ^ & * ( ) ▽',
  '▽ ▽ ~ _ " | ? + ▽ ▽ ▽ ▽',
  '▽ ▽ ▽ ∅ ∅ ∅',
]);

/**
 * The Numpad layer of xsznix's keymap, on the keys the board has: 789 and 456 and 123 on the top,
 * home and bottom rows' inner columns, 0 on the right inner thumb, and + - = and * / on the outer
 * columns. The left hand's F keys are past what the analysis counts, and the dot under 3 is left
 * out, the board's bottom row carrying 123; the left thumbs are busy holding the layer.
 */
const RSTHD_NUMBERS = drawn(
  '3x6+3',
  [
    '▽ ▽ ▽ ▽ ▽ ▽ ▽ p7 p8 p9 ppls past',
    '▽ ▽ ▽ ▽ ▽ ▽ ▽ p4 p5 p6 pmns psls',
    '▽ ▽ ▽ ▽ ▽ ▽ ▽ p1 p2 p3 peql ▽',
    '∅ ∅ ∅ p0 ▽ ▽',
  ],
  HD_KEYPAD,
);

// ---------------------------------------------------------------- Finch

/**
 * The symbols and numbers layer of grassfedreeve's ʻākohekohe keymap, held on the `e` thumb, and its
 * combos for the brackets, which type on it and on the base layer: `<` and `>` held for arrows.
 * The keymap's inner columns are a key higher than this board's.
 */
const FINCH_SYMBOLS = drawn('13332+1', [
  '! @ # 1 2 3',
  '; * _ - $ = 4 5 6 :',
  '+ % & | 0 7 8 9',
  '∅ ▽',
]);
const FINCH_COMBOS: ComboDef[] = [
  chord('left-brace', 'LTR LHR', kp('{'), ['base', 'sym']),
  chord('left-bracket', 'LTM LHM', kp('['), ['base', 'sym']),
  chord('left-paren', 'LTI LHI', kp('('), ['base', 'sym']),
  chord('less', 'LHC LBC', tapHold(kp('<'), kp('←')), ['base', 'sym']),
  chord('right-brace', 'RTR RHR', kp('}'), ['base', 'sym']),
  chord('right-bracket', 'RTM RHM', kp(']'), ['base', 'sym']),
  chord('right-paren', 'RTI RHI', kp(')'), ['base', 'sym']),
  chord('greater', 'RHC RBC', tapHold(kp('>'), kp('→')), ['base', 'sym']),
  chord('slash', 'RBR RBM', kp('/'), ['base', 'sym']),
  chord('backslash', 'RBM RBI', kp('\\'), ['base', 'sym']),
  chord('backtick', 'RTM RTI', kp('`'), ['base', 'sym']),
  chord('shift-left', 'LHR LHM', { kind: 'sk', mod: 'LSHIFT' }),
  chord('shift-right', 'RHM RHR', { kind: 'sk', mod: 'LSHIFT' }),
];

// ---------------------------------------------------------------- Cem Aksoylar's Colemak-DH

/**
 * The symbol layer of his keymap (`includes/3x5.dtsi`), held on the right inner thumb, digits
 * among its symbols, and his combos for the marks it leaves out, which type on it and on the base
 * layer. The keymap's inner columns are a key higher than this board's.
 */
const CAKSOYLAR_SYMBOLS = drawn(
  '23332+2',
  ['! @ # $ 7 8 9 ∅', '+ = _ - % , 4 5 6 .', '¿ * & ^ 0 1 2 3', 'bspc ▽ ∅ ∅'],
  { bspc: TRANSPARENT },
);
const CAKSOYLAR_COMBOS: ComboDef[] = [
  chord('quote', 'RTI RTM', kp("'"), ['base', 'sym']),
  chord('backtick', 'RTM RTR', kp('`'), ['base', 'sym']),
  chord('backslash', 'RBI RBM', kp('\\'), ['base', 'sym']),
  chord('slash', 'RBM RBR', kp('/'), ['base', 'sym']),
  chord('semicolon', 'RBI RBM RBR', kp(';'), ['base', 'sym']),
  chord('left-paren', 'LHR LHI', kp('('), ['base', 'sym']),
  chord('right-paren', 'RHI RHR', kp(')'), ['base', 'sym']),
  chord('left-bracket', 'LHR LHM', kp('['), ['base', 'sym']),
  chord('right-bracket', 'RHM RHR', kp(']'), ['base', 'sym']),
  chord('exclamation', 'LTM LTI', kp('!'), ['sym']),
];

// ---------------------------------------------------------------- Ben Vallack Piano

/**
 * His symbol and number layers (`piano.keymap`), held on the home row: the two symbol layers on the
 * ring and middle fingers, numbers on the pinkies. Its keys type what they do on a US Mac, `£` and
 * the curly quotes among them; `!` is held for `?`. Alpha 2's capitals have a one-shot layer of
 * their own, a comma where Alpha 2 has its full stop.
 */
const PIANO_SYMBOLS = drawn('1222+2', ['£ # $ < > ^', '` ~ - \\ [ ] | /', '▽ ▽ ▽ ▽']);
const PIANO_SYMBOLS_2 = drawn('1222+2', ['@ ’ ” ( ) ;', '* % ! " { } & :', '▽ ▽ ▽ ∅'], {
  '’': tapHold(kp('’'), kp('‘')),
  '”': tapHold(kp('”'), kp('“')),
  '!': tapHold(kp('!'), kp('?')),
});
const PIANO_NUMBERS = drawn('1222+2', ['. 0 1 2 3 4', '- + 5 6 7 8 9 =', '∅ ▽ ▽ ▽']);
const PIANO_ALPHA2_SHIFTED = drawn('1222+2', ['V W M F ▽ Z', 'Q J P K B , X Y', '▽ ▽ ▽ ∅']);

/** Ctrl, Alt and Gui on the top row from each ring finger in, the left modifiers on both hands. */
const PIANO_MODS: Record<string, Mod> = {
  LTR: 'LCTRL',
  LTM: 'LALT',
  LTI: 'LGUI',
  RTI: 'LGUI',
  RTM: 'LALT',
  RTR: 'LCTRL',
};

/**
 * The combos Magic Romak types with on its Numbers and Symbols alone: `º` (`ª` held) and `°` on
 * Numbers, `€` on Symbols. Romak brings them with the two layers.
 */
const NUM_SYM_COMBOS = structuredClone(KEYMAP.combos)
  .map(keymapCombo)
  .filter((c) => c.role !== 'command' && c.layers?.every((l) => l === 'num' || l === 'sym'));

export const SMALL_DEFS: ClassicDef[] = [
  {
    id: 'romak',
    name: 'Romak',
    author: 'Rafael Romão',
    // His write-up says it is built for Portuguese and English users.
    languages: ['en', 'pt'],
    base: { id: 'alpha1', name: 'Alpha 1' },
    // Romak 34 as its author writes it up (rafaelromao.github.io/romak, `docs/index.md`): Alpha 1,
    // a second alpha layer for the accents, `qu` and `ç`, and the Ç extension, a layer for the key
    // after `ç`. The thumbs are Repeat, space, Alpha 2 for the next key and a one-shot Shift. The
    // write-up lists `áé = à` among its Alpha 2 combos: `à` is typed by `á` and `é` together. Its
    // Numbers and Symbols are Magic Romak's (the owner's decision, 2026-11-10), key for key from the
    // keymap file, held on space and the Alpha 2 thumb as there, with their combos; the ten keys
    // Romak's board adds are left unset on them.
    rows: 'q b m g k x l o u ;\nd n s t w z r a e i\ny f c p v j h , . /',
    thumbs: '⟲ space alpha2 shift',
    special: {
      '⟲': REPEAT,
      alpha2: { kind: 'sl', layer: 'alpha2' },
      shift: { kind: 'sk', mod: 'LSHIFT' },
    },
    layers: [
      {
        id: 'alpha2',
        name: 'Alpha 2',
        byKey: {
          LTM: { kind: 'macro', symbols: 'qu' },
          RTI: 'ô',
          RTM: 'ó',
          RTR: 'ú',
          RHI: 'ã',
          RHM: 'á',
          RHR: 'é',
          RHP: 'í',
          // Typing `ç` leaves the Ç extension on for the next key.
          LBM: { kind: 'macro', symbols: 'ç', then: [{ kind: 'sl', layer: 'ccedil' }] },
          RBI: 'õ',
          RBM: 'â',
          RBR: 'ê',
          L1: "'",
          L0: '_',
          R0: '_',
          R1: "'",
        },
      },
      {
        id: 'ccedil',
        name: 'Ç extension',
        byKey: {
          LHI: { kind: 'macro', symbols: 'ão' },
          LBI: { kind: 'macro', symbols: 'ões' },
          RHI: 'ã',
          RBI: 'õ',
        },
      },
      keymapLayer('num', (b) => b),
      keymapLayer('sym', (b) => b),
    ],
    holds: { L0: 'num', R0: 'sym' },
    combos: [
      { id: 'à', keys: ['RHM', 'RHR'], binding: { kind: 'kp', symbol: 'à' }, layers: ['alpha2'] },
      ...NUM_SYM_COMBOS,
    ],
    repeatPolicy: { doubledLetters: 'repeatKey' },
    description:
      "Romak 34 (3x5+2) for Portuguese and English: a repeat key, Alpha 2 for the accents, qu and ç, the combo of á and é that types à, the Ç extension, and Magic Romak's Numbers and Symbols.",
    link: 'https://rafaelromao.github.io/romak',
  },
  /**
   * Magic Romak: Romak on 24 keys, two alpha layers and the adaptive behaviours.
   *
   * Its letters, layers and combos are what the importer reads from the keymap-drawer file of its
   * author's keymap (`KEYMAP`): the home block mods and the dead-key combos with them. What
   * keymap-drawer has no field for is added here: the adaptive keys (`h`/`v` and the alt repeat), a
   * sentence space and a sentence morph on the thumbs, caps word on the shift key, the accents as
   * macros that tag the press, `qu`, and the keymap's combo timeout. So is `ª` held on `º`, which
   * the file draws and the importer does not read (`HELD_SYMBOLS`).
   *
   * The firmware needs extra layers for these — pre-shifted copies of the alphas for caps word and
   * shifted Alpha 2, and a one-shot layer armed by every accent macro so the repeat key can offer
   * follow-ups — and, without the module zmk-sentence-case, one for sentence case. None of
   * them is a layer a typist reaches. Sentence case is a sentence space on the space key's tap. Caps
   * word is the `caps_word` behaviour, on the shift key in a mod morph, so shift pressed while shift
   * is on starts it, as in its keymap, and shifted Alpha 2 is simply shift state. The alt-repeat
   * follow-ups match on the tag the accent macro leaves behind. What is left is the layers you can
   * see, its keymap's own: Alpha 1, Alpha 2, the Ç extension, Numbers and Symbols.
   */
  {
    id: 'magic-romak',
    name: 'Magic Romak',
    author: 'Rafael Romão',
    // He writes English and Portuguese: his keymap has no `¿` `¡`, `œ` or `ß`.
    languages: ['en', 'pt'],
    geometry: '1333+2',
    base: { id: 'alpha1', name: 'Alpha 1' },
    // Holding space reaches the numbers and holding the Alpha 2 key the symbols; the space's tap is
    // a sentence space, so both live on one key.
    byKey: {
      ...sourceLayer(KEYMAP, 'alpha1').bindings,
      // The file draws the Gui hold of the `h` key; its tap is the adaptive key.
      RBI: withTap(sourceLayer(KEYMAP, 'alpha1').bindings.RBI, adaptiveKey('h', 'v')),
      L1: ALT_REPEAT,
      L0: SPACE_OR_NUMBERS,
      R0: ALPHA2_OR_SYMBOLS,
      R1: SHIFT_OR_CAPS_WORD,
    },
    space: 'L0',
    layers: [
      keymapLayer('alpha2', (b) => ({
        ...Object.fromEntries(Object.entries(b).map(([id, binding]) => [id, tagging(binding)])),
        LTM: { kind: 'macro', symbols: 'qu', tag: ALPHA2_TAG },
        LBI: adaptiveKey('v', 'h'),
      })),
      keymapLayer('ccedil', (b) => b),
      keymapLayer('num', (b) => b),
      keymapLayer('sym', (b) => b),
    ],
    // The accent combo tagged, as Alpha 2's accents are.
    combos: structuredClone(KEYMAP.combos)
      .map(keymapCombo)
      .map((c) => ({ ...c, binding: tagging(c.binding) })),
    shift: { key: 'R1', kind: 'sk' },
    behaviorDefaults: {
      sl: { quickRelease: true, ignoreModifiers: false, releaseAfterMs: 1000 },
      sk: { quickRelease: true, ignoreModifiers: true, releaseAfterMs: 1500 },
    },
    repeatPolicy: { doubledLetters: 'repeatKey' },
    activators: {
      alpha2: [
        { from: 'alpha1', via: 'key:alpha1/R0' },
        { from: 'ccedil', via: 'key:ccedil/L1' },
      ],
      num: [{ from: 'alpha1', via: 'key:alpha1/L0' }],
      sym: [
        { from: 'alpha1', via: 'key:alpha1/R0' },
        { from: 'num', via: 'key:num/R0' },
      ],
    },
    description:
      'Romak 24 for English and Portuguese, with adaptive keys (h/v), alt repeat, sentence case, caps word and dead keys.',
    link: 'https://rafaelromao.github.io/romak',
  },
  {
    id: 'hands-down-neu',
    name: 'Hands Down Neu',
    author: 'Alan Reiser',
    rows: "w f m p v # . ' / j\nr s n t b , a e i h\nx c l d g - u o y k",
    thumbs: 'bspc ⇧ space ret',
    special: {
      ...HD_SHIFT_PAIRS,
      // Neu's apostrophe shifts to a double quote, not to `>`.
      "'": { kind: 'kp', symbol: "'", shifted: '"' },
      '⇧': { kind: 'hold_tap', tap: NOTHING, hold: { kind: 'mod', mod: 'LSHIFT' } },
    },
    shift: { key: 'L0', kind: 'hold' },
    combos: [{ keys: 'f p', types: 'q' }, { keys: 's t', types: 'z' }, ...HD_BASE_COMBOS],
    layers: HD_LAYERS.filter((layer) => layer.id !== 'numpad'),
    holds: { L1: 'num', R0: 'sym', RHC: 'num' },
    homeRowMods: HD_MODS,
    description: "Hands Down Neu, with its author's Symbols and Numbers.",
    link: HANDS_DOWN,
    note: 'Letters from layouts/hd/nu-config.h, layers from moutis_layers.h and combos from moutis_combo_def.c.',
  },
  {
    id: 'hands-down-gold',
    name: 'Hands Down Gold',
    author: 'Alan Reiser',
    rows: 'j g m p v # . / " \'\nr s n d b , a e i h\nx f l c w - u o y k',
    thumbs: 'bspc t space ret',
    special: HD_SHIFT_PAIRS,
    combos: [{ keys: 'g p', types: 'q' }, { keys: 's d', types: 'z' }, ...HD_COMBOS],
    layers: HD_LAYERS,
    holds: { L1: 'num', R0: 'sym', LHC: 'numpad', RHC: 'num' },
    homeRowMods: HD_MODS,
    description:
      "Hands Down Gold: t on a thumb, q and z on chords, and its author's Symbols, Numbers and numpad.",
    link: HANDS_DOWN,
    note: 'Letters from layouts/hd/au-config.h, layers from moutis_layers.h and combos from moutis_combo_def.c.',
  },
  {
    id: 'hands-down-promethium',
    name: 'Hands Down Promethium',
    author: 'Alan Reiser',
    rows: 'v w g m j # . / " \'\ns n t h k , a e i c\nf p d l x - u o y b',
    thumbs: 'bspc r space ret',
    special: HD_SHIFT_PAIRS,
    combos: [{ keys: 'w m', types: 'q' }, { keys: 'n h', types: 'z' }, ...HD_COMBOS],
    layers: HD_LAYERS,
    holds: { L1: 'num', R0: 'sym', LHC: 'numpad', LBP: 'num' },
    homeRowMods: HD_MODS,
    description:
      "Hands Down Promethium: r on a thumb, q and z on chords, and its author's Symbols, Numbers and numpad.",
    link: HANDS_DOWN,
    note: 'Letters from layouts/hd/pm-config.h, layers from moutis_layers.h and combos from moutis_combo_def.c.',
  },
  {
    id: 'hands-down-vibranium',
    name: 'Hands Down Vibranium',
    author: 'Alan Reiser',
    rows: 'x w m g j # . / " \'\ns c n t k , a e i h\nb p l d v - u o y f',
    thumbs: 'bspc r space ret',
    special: HD_SHIFT_PAIRS,
    combos: [{ keys: 'w g', types: 'q' }, { keys: 'c t', types: 'z' }, ...HD_COMBOS],
    layers: HD_LAYERS,
    holds: { L1: 'num', R0: 'sym', LHC: 'numpad', RHC: 'num' },
    homeRowMods: HD_MODS,
    description:
      "Hands Down Vibranium: r on a thumb, q and z on chords, and its author's Symbols, Numbers and numpad.",
    link: HANDS_DOWN,
    note: 'Letters from layouts/hd/vb-config.h, layers from moutis_layers.h and combos from moutis_combo_def.c.',
  },
  {
    id: 'rsthd',
    name: 'RSTHD',
    author: 'xsznix',
    geometry: '3x6+3',
    rows: "∅ j c y f k z l , u q =\n∅ r s t h d m n a i o '\nls / v g p b x w . ; - rs",
    // The author's thumbs are e, Backspace, Enter and space: e and space are on the inner thumbs,
    // Backspace and Enter on the outer ones, which type nothing the analysis counts.
    thumbs: 'bspc ∅ e space ret ∅',
    special: { ...COMMON, ls: { kind: 'mod', mod: 'LSHIFT' }, rs: { kind: 'mod', mod: 'RSHIFT' } },
    layers: [
      { id: 'sym', name: 'Symbols', byKey: RSTHD_SYMBOLS },
      { id: 'num', name: 'Numbers', byKey: RSTHD_NUMBERS },
    ],
    // His keymap holds its layers on the lower key of the inner column of each hand's thumb
    // cluster: its Numpad on the left, its Special layer on the right. Here that is the inner thumb
    // of each hand, e and space, each still typing what it types: the thumbs rest there, and the
    // left outer thumb alone would share a finger with e, a same-finger pair before each symbol, so
    // the inner thumbs have the lowest SFB.
    holds: { L0: 'num', R0: 'sym' },
    // Shift on the outer bottom keys, held: `ls` on the left bottom outer key, `rs` on the right.
    shift: { key: 'LBO', kind: 'hold' },
    description:
      "RSTHD: e on the left thumb, from its author's ErgoDox firmware, its author's Numpad layer held on the left inner thumb and its Special layer of symbols on the right, and Shift on the outer bottom keys.",
    link: 'https://github.com/xsznix/qmk_firmware/blob/master/keyboards/ergodox_ez/keymaps/rsthd/keymap.c',
  },
  {
    id: 't-34',
    name: 'T-34',
    author: 'Jonas Hietala',
    rows: 'j c y f p x w o u .\nr s t h k m n a i ⟲\n, v g d b / l ( ) _',
    thumbs: 'shrt space e spec',
    special: {
      ...COMMON,
      '⟲': REPEAT,
      // A one-shot Shortcuts layer, which LayerBench does not have.
      shrt: TRANSPARENT,
      spec: { kind: 'sl', layer: 'spec' },
    },
    combos: [
      { keys: 'j c', types: 'q' },
      { keys: 'c y', types: 'qu' },
      { keys: 'y f', types: 'z' },
      ...T34_COMBOS,
    ],
    layers: [
      { id: 'swe', name: 'Swedish', byKey: T34_SWEDISH },
      { id: 'num', name: 'Numbers', byKey: T34_NUMBERS },
      { id: 'sym', name: 'Symbols', byKey: T34_SYMBOLS },
      { id: 'spec', name: 'Specials', byKey: T34_SPECIALS },
    ],
    description:
      "T-34: e on the right thumb, a repeat key on the home row, q, qu and z on chords, and its author's digits and symbols on thumb combos and layers.",
    link: 'https://github.com/treeman/qmk_firmware/tree/master/keyboards/ferris/keymaps/treeman',
    note: 'Letters and layers from keymap.c, combos from combos.def.',
  },
  {
    id: 'magic-sturdy',
    name: 'Magic Sturdy',
    author: 'Ikcelaks, as Pascal Getreuer types it',
    rows: "v m l c p b ★ u o q\ns t r d y f n e a i\nx k j g w z h , . '",
    thumbs: 'unds space ⟲ esc',
    // The author's keymap gives the period a shifted twin of its own, `?`, on the key it rests on.
    special: {
      ...COMMON,
      '★': STURDY_ADAPTIVE,
      '⟲': REPEAT,
      unds: kp('_'),
      '.': STURDY_PERIOD,
    },
    layers: [
      { id: 'sym', name: 'Symbols', byKey: STURDY_SYMBOLS },
      { id: 'num', name: 'Numbers', byKey: STURDY_NUMBERS },
    ],
    holds: { LHR: 'sym', RHR: 'sym', RHI: 'num' },
    combos: STURDY_COMBOS,
    homeRowMods: STURDY_MODS,
    description:
      "Magic Sturdy: an adaptive key in the letter block and a repeat key on a thumb, and its keymap's Symbols and Numbers. Its rules are the ones that type letters.",
    link: 'https://github.com/getreuer/qmk-keymap',
    note: 'Letters and layers from getreuer.c.',
  },
  {
    id: 'nordrassil',
    name: 'Nordrassil',
    author: 'empressabyss',
    geometry: '3x6+3',
    rows: "∅ j y o u - q g n w k ∅\n∅ h i e a . m d r s p v\n∅ x / ' , ; z c l f b ∅",
    thumbs: '∅ space ⟐l ⟐r t ∅',
    special: { ...COMMON, '⟐l': arcane(NORDRASSIL_LEFT), '⟐r': arcane(NORDRASSIL_RIGHT) },
    description:
      "Nordrassil as its README publishes it: t on the right thumb and an arcane key on each, modelled as repeating the letter its own hand typed (the author's adaptive outputs are not published with it). The README notes a 2025 refinement.",
    link: 'https://github.com/empressabyss/nordrassil',
  },
  {
    id: 'finch',
    name: 'Finch',
    author: 'grassfedreeve',
    geometry: '13332+1',
    rows: "l y w f o ,\nc r s t m p n a i u\nx g d k b h ' .",
    thumbs: 'space e',
    special: COMMON,
    combos: [
      { keys: 'w y', types: 'qu' },
      { keys: 'l y', types: 'v' },
      { keys: 'x g', types: 'z' },
      { keys: 'd g', types: 'j' },
      ...FINCH_COMBOS,
    ],
    layers: [{ id: 'sym', name: 'Symbols and numbers', byKey: FINCH_SYMBOLS }],
    homeRowMods: {
      LHP: 'LSHIFT',
      LHR: 'LCTRL',
      LHM: 'LALT',
      LHI: 'LGUI',
      RHP: 'LSHIFT',
      RHR: 'LCTRL',
      RHM: 'LALT',
      RHI: 'LGUI',
    },
    holds: { R0: 'sym' },
    description:
      "Finch on its native twenty-six-key board: e on a thumb; v, z, j and qu on chords; its keymap's symbols and numbers layer. Its adaptive swaps are not modelled.",
    link: 'https://github.com/grassfedreeve/finch',
    note: 'Combos and layers from https://github.com/grassfedreeve/zmk-config-akohekohe.',
  },
  {
    id: 'caksoylar',
    name: "Cem Aksoylar's Colemak-DH",
    author: 'Cem Aksoylar (caksoylar)',
    geometry: '23332+2',
    rows: "q w f p l u y '\na r s t b k n e i o\nx c d g m h , .",
    thumbs: 'esc space sym ret',
    special: {
      ...COMMON,
      sym: tapHold(NOTHING, { kind: 'mo', layer: 'sym' }),
      ret: tapHold(NOTHING, { kind: 'mod', mod: 'LSHIFT' }),
    },
    homeRowMods: {
      LHP: 'LCTRL',
      LHR: 'LGUI',
      LHM: 'LALT',
      LHI: 'LSHIFT',
      RHP: 'LCTRL',
      RHR: 'LGUI',
      RHM: 'LALT',
      RHI: 'LSHIFT',
    },
    shift: { key: 'R1', kind: 'hold' },
    combos: [
      { keys: 'w f', types: 'q' },
      { keys: 'f p', types: 'j' },
      { keys: 'c d', types: 'v' },
      { keys: 'x c', types: 'z' },
      ...CAKSOYLAR_COMBOS,
    ],
    layers: [{ id: 'sym', name: 'Symbols', byKey: CAKSOYLAR_SYMBOLS }],
    description:
      "The Colemak-DH variant one of ZMK's maintainers types on his thirty-key Rommana: j, v and z on chords, and his keymap's Symbols.",
    link: 'https://github.com/caksoylar/zmk-config',
    note: 'Letters from keymap-drawer/rommana.yaml, layers from config/includes/3x5.dtsi and combos from config/includes/combos.dtsi.',
  },
  {
    id: 'uno',
    name: 'Uno',
    author: 'Giorgi Chavchanidze',
    byKey: {
      LTP: ',',
      LTR: 'j',
      LTM: 'b',
      LTI: 'w',
      LTC: 'y',
      RTC: 'g',
      RTI: 'p',
      RTM: 'v',
      RTR: 'n',
      RTP: '-',
      LHP: 'f',
      LHR: 'hm',
      LHM: 'on',
      LHI: 'e',
      LHC: 'u',
      RHC: 'd',
      RHI: 't',
      RHM: 'space',
      RHR: 's',
      RHP: 'c',
      LBP: '.',
      LBR: 'z',
      LBM: 'x',
      LBI: 'o',
      LBC: "'",
      RBC: 'k',
      RBI: 'm',
      RBM: 'q',
      RBR: 'h',
      RBP: '/',
      L1: 'i',
      L0: 'a',
      R0: 'r',
      R1: 'l',
    },
    special: { hm: UNO_HM, on: UNO_ON },
    description:
      'Uno: a, i, r and l on the thumbs, space under the right middle finger, and two adaptive keys (h or m, o or n). Made for a 5×15 ortholinear grid; its letters fit thirty-four keys. Thumb letters as in its QMK keymap.',
    link: 'https://lykt.xyz/uno/',
    note: 'That keymap is at https://github.com/gkbd/qmk_firmware/tree/one/keyboards/idobo/keymaps/gkbd_uno.',
  },
  {
    id: 'ben-vallack-piano',
    name: 'Ben Vallack Piano',
    author: 'Ben Vallack',
    geometry: '1222+2',
    byKey: {
      LTR: 'l',
      LTM: 'g',
      LTI: 'd',
      RTI: 'h',
      RTM: 'u',
      RTR: 'o',
      LHP: 'i',
      LHR: 's',
      LHM: 'r',
      LHI: 't',
      RHI: 'n',
      RHM: 'e',
      RHR: 'a',
      RHP: 'c',
      L1: 'space',
      L0: '⇧',
      R0: 'caps2',
      R1: 'alpha2',
    },
    layers: [
      {
        id: 'alpha2',
        name: 'Alpha 2',
        byKey: {
          LTR: 'v',
          LTM: 'w',
          LTI: 'm',
          RTI: 'f',
          RTM: "'",
          RTR: 'z',
          LHP: 'q',
          LHR: 'j',
          LHM: 'p',
          LHI: 'k',
          RHI: 'b',
          RHM: '.',
          RHR: 'x',
          RHP: 'y',
        },
      },
      { id: 'sym', name: 'Symbols 1', byKey: PIANO_SYMBOLS },
      { id: 'symbols2', name: 'Symbols 2', byKey: PIANO_SYMBOLS_2 },
      { id: 'num', name: 'Numbers', byKey: PIANO_NUMBERS },
      { id: 'alpha2cap', name: 'Alpha 2 shifted', byKey: PIANO_ALPHA2_SHIFTED },
    ],
    special: {
      '⇧': { kind: 'sk', mod: 'LSHIFT' },
      alpha2: { kind: 'sl', layer: 'alpha2' },
      caps2: { kind: 'sl', layer: 'alpha2cap' },
    },
    holds: { LHP: 'num', LHR: 'symbols2', LHM: 'sym', RHM: 'sym', RHR: 'symbols2', RHP: 'num' },
    homeRowMods: PIANO_MODS,
    description:
      "Eighteen keys: fourteen letters on the base layer, the rest one tap away on a second letter layer, a one-shot Shift where its keymap has a repeat key, and its keymap's symbol and number layers held on the home row.",
    link: 'https://github.com/benvallack/zmk-config-piano',
    note: 'Letters and layers from piano.keymap.',
  },
];
