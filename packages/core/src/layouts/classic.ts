import { getGeometryPreset } from '../geometry/presets.js';
import { importTextLayout } from '../layout/text.js';
import type { Binding, ComboDef, Layout, Mod } from '../layout/types.js';

/** A key as a definition writes it: a token, or the binding itself. */
export type KeyDef = string | Binding;

export interface ClassicDef {
  id: string;
  name: string;
  author?: string;
  /** The letter block, three lines of tokens read left to right across both hands. */
  rows?: string;
  /** Thumb tokens (left outer→inner, right inner→outer); `space` marks the space key. */
  thumbs?: string;
  /**
   * Tokens by key id, for a board whose rows the text cannot describe (one with no bottom row,
   * say). Used instead of `rows` and `thumbs`. A key may hold its binding itself instead of a
   * token.
   */
  byKey?: Record<string, KeyDef>;
  /**
   * Keys that are not one symbol, by the token written for them: a repeat or adaptive key, a layer
   * key, a key that types nothing the analysis counts (`null` leaves the position empty).
   */
  special?: Record<string, Binding | null>;
  /**
   * Symbols on chords: the tokens of the keys pressed together on the base layer, and what the
   * chord types; or a combo written whole, kept as it is.
   */
  combos?: ({ keys: string; types: string } | ComboDef)[];
  /**
   * Further layers: letter layers, reached from the base layer by a `special` key, and the layers
   * its author's keymap defines past the letters: its Numbers and Symbols by the ids `num` and
   * `sym`, the others by their own.
   */
  layers?: { id: string; name: string; byKey: Record<string, KeyDef> }[];
  /**
   * The base layer's keys its author's keymap holds for a layer, by key: the layer held, the key
   * still typing what it typed when tapped.
   */
  holds?: Record<string, string>;
  /** Board this layout was designed for; the 34-key split columnar board when omitted. */
  geometry?: string;
  /** The base layer's id and name, for a layout with more than one alpha layer; `base`, Base. */
  base?: { id: string; name: string };
  /** The key that types space, when `byKey` gives it a binding rather than the `space` token. */
  space?: string;
  /**
   * The home row mods its author's keymap holds: by key, a modifier or any other hold, each key
   * still typing what it typed. A layout whose keymap holds none has none.
   */
  homeRowMods?: Readonly<Record<string, Mod | Binding>>;
  /** The shift key, when the layout has one of its own. */
  shift?: Layout['keys']['shift'];
  /** How long one-shot layers and keys wait, and what releases them. */
  behaviorDefaults?: Layout['behaviorDefaults'];
  /** Whether a doubled letter is typed with the repeat key. */
  repeatPolicy?: Layout['repeatPolicy'];
  /** The ways into layers the analysis is told rather than left to find. */
  activators?: Layout['activators'];
  description?: string;
  /** Where the letter arrangement came from, one http(s) URL: the layout's link. */
  link?: string;
  /**
   * What the link alone does not say, such as the file there or a second source: a sentence, added
   * to the description.
   */
  note?: string;
  /**
   * The languages its author states it is for, by tag: a text in a language, or a corpus of one,
   * that the author's own page or keymap names counts. A layout whose author states none is for
   * English. Each is a language the layout types, every letter it needs (`lang/coverage.ts`).
   */
  languages?: readonly string[];
}

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/** The repeat key, `⟲`. */
export const REPEAT: Binding = { kind: 'key_repeat' };

/**
 * A key whose author's firmware does what the analysis does not simulate (Escape, Enter,
 * Backspace, a layer LayerBench does not have): transparent, as a key left unset is.
 */
export const TRANSPARENT: Binding = { kind: 'trans' };

/** The tap of a key that only holds: drawn with what it holds along its bottom, nothing above. */
export const NOTHING: Binding = { kind: 'none' };

/** Bindings from keys by id: a binding as it is, a token with the special ones swapped in. */
function bindingsOf(
  byKey: Record<string, KeyDef>,
  special: Record<string, Binding | null>,
): Record<string, Binding> {
  const out: Record<string, Binding> = {};
  for (const [id, key] of Object.entries(byKey)) {
    const s =
      typeof key !== 'string'
        ? key
        : key in special
          ? special[key]
          : key === 'space'
            ? kp(' ')
            : kp(key);
    if (s) out[id] = s;
  }
  return out;
}

/** The key that types `token` on the base layer; a combo names its keys this way. */
function keyFor(bindings: Record<string, Binding>, token: string, layout: string): string {
  const ids = Object.entries(bindings)
    .filter(([, b]) => b.kind === 'kp' && b.symbol === token)
    .map(([id]) => id);
  if (ids.length !== 1) throw new Error(`${layout}: no single key types ${token}`);
  return ids[0];
}

/**
 * Layouts of one layer, as their authors' sources draw them, each on the board LayerBench has it
 * on: the 34-key one unless its `geometry` names another.
 */
export const CLASSIC_DEFS: ClassicDef[] = [
  {
    id: 'qwerty',
    name: 'Qwerty',
    rows: 'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /',
  },
  {
    id: 'dvorak',
    name: 'Dvorak',
    author: 'August Dvorak',
    rows: "' , . p y f g c r l\na o e u i d h t n s\n; q j k x b m w v z",
  },
  {
    id: 'colemak',
    name: 'Colemak',
    author: 'Shai Coleman',
    rows: 'q w f p g j l u y ;\na r s t d h n e i o\nz x c v b k m , . /',
  },
  {
    id: 'colemak-dh',
    name: 'Colemak-DH',
    author: 'Shai Coleman / Steve P',
    rows: 'q w f p b j l u y ;\na r s t g m n e i o\nz x c d v k h , . /',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    author: 'StronglyTyped',
    rows: "b l d w z ' f o u j\nn r t s g y h a e i\nq x m c v k p . - /",
  },
  {
    id: 'gallium',
    name: 'Gallium',
    author: 'Bryson',
    rows: "b l d c v z y o u ,\nn r t s g p h a e i\nq x m w j k f ' ; .",
  },
  {
    id: 'canary',
    name: 'Canary',
    author: 'Eve',
    rows: "w l y p b z f o u '\nc r s t g m n e i a\nq j v d k x h / , .",
  },
  {
    id: 'sturdy',
    name: 'Sturdy',
    author: 'Oxey',
    geometry: '3x6+3',
    special: { '∅': null },
    rows: "∅ v m l c p x f o u j ∅\n∅ s t r d y . n a e i -\n∅ z k q g w b h ' ; , ∅",
  },
  {
    id: 'aptv3',
    name: 'APTv3',
    author: 'Apsu',
    geometry: '3x6+3',
    special: { '∅': null },
    rows: "∅ w g d f b q l u o y ∅\n∅ r s t h k j n e a i ;\n∅ x c m p v z , . ' / ∅",
  },
  {
    id: 'night',
    name: 'Night',
    author: 'Valorance',
    rows: "b f l k q p g o u .\nn s h t m y c a e i\nx v j d z ' w / ; ,",
    // Twenty-five letters on the alphas and `r` on a thumb, which is what the layout is about: Shift
    // on the outer thumbs, `r` on the left inner one and space on the right inner one, as its author
    // draws them.
    thumbs: '⇧ r space ⇧',
    special: { '⇧': { kind: 'hold_tap', tap: NOTHING, hold: { kind: 'mod', mod: 'LSHIFT' } } },
    shift: { key: 'R1', kind: 'hold' },
    description:
      'Night: r on the left inner thumb, leaving the home row to the other twenty-five letters; space on the right inner thumb, Shift on both outer ones.',
    link: 'https://github.com/va1orance/valorance-website/tree/main/night',
    note: "The link is the source of its author's site, valorance.net/night.",
  },
  {
    id: 'dusk',
    name: 'Dusk',
    author: 'Aorta3698',
    rows: "x f d p q j ' o u .\nn s t c y m h a e i\nb v k g w z l _ / ,",
    // `r` on the left thumb and space on the right one.
    thumbs: '∅ r space',
    special: { '∅': null },
    description:
      'Dusk: r on the left thumb and space on the right one; its author draws an underscore on the bottom key of the right middle finger.',
    link: 'https://github.com/Aorta3698/dusk',
  },
  {
    id: 'recurva',
    name: 'Recurva',
    author: 'GalileoBlues',
    rows: "f r d p v q j u o y\ns n t c b . h e a i\nz x k g w m l ; ' ,",
    link: 'https://github.com/GalileoBlues/Recurva',
  },
  {
    id: 'focal',
    name: 'Focal',
    author: 'Keyhabit',
    rows: "v l h g k q f o u j\ns r n t b y c a e i\nz x m d p ' w . ; ,",
    link: 'https://github.com/Keyhabit/Focal-keyboard-layout',
  },
  {
    id: 'nerps',
    name: 'Nerps',
    author: 'Smudge',
    rows: "x l d p g z k o u ;\nn r t s w y h e i a\nq j m c v b f ' , .",
    link: 'https://www.reddit.com/r/KeyboardLayouts/comments/tpwyjc/',
    note: "Its author is Smudge in the Layouts Doc, in Gallium's README and in cmini.",
  },
  {
    id: 'engram',
    name: 'Engram',
    author: 'Arno Klein',
    rows: 'b y o u \' " l d w v\nc i e a , . h t s n\ng x j k - ? r m f p',
    // The original board has eleven columns: four finger columns a hand with the two inner ones
    // (`' " , . - ?`) between them, and a last one past the right pinky that holds `z` and `q`. A
    // 34-key split has ten, so every letter of those ten stays on its finger and `z` and `q` go on
    // the thumbs beside space.
    thumbs: 'space q z',
    description:
      "Engram on 34 keys: z and q, which sit past the right pinky on its author's board, go on thumbs.",
    link: 'https://github.com/binarybottle/engram-2021',
  },
  {
    id: 'sunlight',
    name: 'Sunlight',
    author: 'Cyanophage',
    rows: 'f w h g k , o u y p\ns n l t v . a e i c\nx b m d q = ; / - z',
    // `r` on a thumb by design; `j` on another because the original board has an extra column.
    thumbs: 'space r j',
    link: 'https://cyanophage.github.io/#sunlight',
  },
  {
    id: 'snth',
    name: 'SNTH',
    author: 'Wren',
    rows: "x p d m q = y o u ,\ns n t h v g c a e i\nf b k l j z w ' / .",
    thumbs: 'space r',
    link: 'https://www.reddit.com/r/KeyboardLayouts/comments/18jefux/snth/',
  },
  {
    id: 'aptmak',
    name: 'Aptmak',
    author: 'Apsu',
    rows: "v w f p b j l u y '\nr s t h k x n a i o\n; c g d q z m , . /",
    // Twenty-five letters plus `e` on the right thumb, as its README draws it: a sub-30 alpha block.
    // Its README draws no `q` or `z`: they are on the inner bottom keys, and the pinky bottom keys
    // carry the marks `;` and `/`, as cmini has them.
    thumbs: 'space ∅ e',
    special: { '∅': null },
    description: 'Aptmak: e on the right thumb, so the alphas fit in twenty-five keys.',
    link: 'https://github.com/Apsu/aptmak',
  },
  {
    id: 'bird',
    name: 'Bird',
    author: 'jcmkk3',
    // Twenty-six keys: the pinky loses its bottom key and the inner index its top one.
    geometry: '23332+2',
    rows: "x c l f y o u '\nr s n t p k h e i a\nw m g b j d , .",
    // The author's thumbs: space on the left inner one, Shift held on the right inner one, and
    // Symbols held on the right outer one; the left outer one types nothing.
    thumbs: '∅ space ⇧ ∅',
    special: {
      '∅': TRANSPARENT,
      '⇧': { kind: 'hold_tap', tap: NOTHING, hold: { kind: 'mod', mod: 'LSHIFT' } },
    },
    holds: { R1: 'sym' },
    combos: [
      { keys: 'c l', types: 'v' },
      { keys: 'w m', types: 'z' },
      { keys: 'm g', types: 'q' },
      {
        id: '{',
        keys: ['LTR', 'LHR'],
        binding: { kind: 'kp', symbol: '{' },
        layers: ['base', 'sym', 'num'],
      },
      {
        id: '}',
        keys: ['RTR', 'RHR'],
        binding: { kind: 'kp', symbol: '}' },
        layers: ['base', 'sym', 'num'],
      },
      {
        id: '(',
        keys: ['LTM', 'LHM'],
        binding: { kind: 'kp', symbol: '(' },
        layers: ['base', 'sym', 'num'],
      },
      {
        id: ')',
        keys: ['RTM', 'RHM'],
        binding: { kind: 'kp', symbol: ')' },
        layers: ['base', 'sym', 'num'],
      },
      {
        id: '[',
        keys: ['LTI', 'LHI'],
        binding: { kind: 'kp', symbol: '[' },
        layers: ['base', 'sym', 'num'],
      },
      {
        id: ']',
        keys: ['RTI', 'RHI'],
        binding: { kind: 'kp', symbol: ']' },
        layers: ['base', 'sym', 'num'],
      },
    ],
    layers: [
      {
        id: 'sym',
        name: 'Symbols',
        byKey: {
          LTP: '!',
          LTR: '@',
          LTM: '#',
          LTI: '$',
          LHC: '%',
          RHC: '^',
          RTI: '&',
          RTM: ';',
          RTR: ':',
          RTP: '?',
          LHP: '~',
          LHR: '=',
          LHM: '+',
          LHI: '*',
          LBC: '`',
          RBC: '\\',
          LBR: '_',
          LBM: '-',
          LBI: '/',
          RBI: '|',
          RBM: '<',
          RBR: '>',
          // Numbers is reachable only from Symbols: the base layer holds none of it, and the hold
          // counts only while Symbols itself is held.
          L1: {
            kind: 'hold_tap',
            tap: NOTHING,
            hold: { kind: 'mo', layer: 'num', requiresLayer: 'sym' },
          },
        },
      },
      // Numbers is reached from Symbols' L1, and types the digits and the comma and the dot the
      // author's keymap has on them; its thumbs are space, Shift and the Symbols hold.
      {
        id: 'num',
        name: 'Numbers',
        byKey: {
          LHP: '1',
          LHR: '2',
          LHM: '3',
          LHI: '4',
          LBC: '5',
          RBC: '6',
          RHI: '7',
          RHM: '8',
          RHR: '9',
          RHP: '0',
          RBM: ',',
          RBR: '.',
        },
      },
    ],
    shift: { key: 'R0', kind: 'hold' },
    description: 'Bird on its native twenty-six-key board, in the Hands Down family.',
    link: 'https://github.com/jcmkk3/bird-layout',
  },
  {
    id: 'bird-30',
    name: 'Bird 30',
    author: 'jcmkk3',
    rows: "x c l f v z y o u '\nr s n t p k h e i a\nq w m g b j d , . /",
    description: 'Bird filled out to a thirty-key alpha block.',
    link: 'https://github.com/jcmkk3/bird-layout',
  },
];

export function classicLayout(def: ClassicDef): Layout {
  const preset = def.geometry ?? '3x5+2';
  const special = def.special ?? {};
  let layout: Layout;
  if (def.byKey) {
    const ids = new Set(getGeometryPreset(preset).keys.map((k) => k.id));
    for (const id of Object.keys(def.byKey)) {
      if (!ids.has(id)) throw new Error(`${def.name}: ${preset} has no key ${id}`);
    }
    const bindings = bindingsOf(def.byKey, special);
    const space = def.space ?? Object.entries(def.byKey).find(([, k]) => k === 'space')?.[0];
    if (!space) throw new Error(`${def.name}: no key is space`);
    layout = {
      format: 'layerbench/layout@1',
      name: def.name,
      hostLocale: 'symbols',
      geometry: { preset },
      keys: { space },
      layers: [{ id: 'base', name: 'Base', bindings }],
    };
  } else {
    const text = def.thumbs ? `${def.rows}\n${def.thumbs}` : `${def.rows}\nspace`;
    layout = importTextLayout(text, preset, def.name).layout;
    const base = layout.layers[0].bindings;
    for (const [id, b] of Object.entries(base)) {
      if (b.kind !== 'kp' || b.symbol === undefined || !(b.symbol in special)) continue;
      const s = special[b.symbol];
      if (s) base[id] = s;
      else delete base[id];
    }
  }
  if (def.base) Object.assign(layout.layers[0], def.base);
  for (const extra of def.layers ?? []) {
    layout.layers.push({
      id: extra.id,
      name: extra.name,
      bindings: bindingsOf(extra.byKey, special),
    });
  }
  if (def.combos) {
    const [{ id: baseId, bindings: base }] = layout.layers;
    layout.combos = def.combos.map((combo): ComboDef => {
      if (!('types' in combo)) return combo;
      const { keys, types } = combo;
      return {
        id: types,
        keys: keys.split(' ').map((t) => keyFor(base, t, def.name)),
        binding: types.length === 1 ? kp(types) : { kind: 'macro', symbols: types },
        layers: [baseId],
      };
    });
  }
  const keys = new Set(getGeometryPreset(preset).keys.map((k) => k.id));
  const base = layout.layers[0].bindings;
  for (const [id, layer] of Object.entries(def.holds ?? {})) {
    if (!keys.has(id)) throw new Error(`${def.name}: ${preset} has no key ${id}`);
    // A key with nothing of its own to tap still is a tap-hold, tapping nothing.
    const tap = base[id];
    const tapped = !tap || tap.kind === 'trans' || tap.kind === 'none' ? NOTHING : tap;
    base[id] = { kind: 'hold_tap', tap: tapped, hold: { kind: 'mo', layer } };
  }
  // A one-shot Shift on the base layer is the Shift the analysis types capitals with.
  const shift = Object.entries(layout.layers[0].bindings).find(
    ([, b]) => b.kind === 'sk' && b.mod === 'LSHIFT',
  )?.[0];
  if (shift) layout.keys = { ...layout.keys, shift: { key: shift, kind: 'sk' } };
  layout.id = def.id;
  layout.author = def.author;
  layout.description = [
    def.description ?? `${def.name} on a split columnar board (space on the left thumb).`,
    def.note,
  ]
    .filter(Boolean)
    .join(' ');
  if (def.link) layout.link = def.link;
  if (def.shift) layout.keys = { ...layout.keys, shift: def.shift };
  if (def.behaviorDefaults) layout.behaviorDefaults = def.behaviorDefaults;
  if (def.repeatPolicy) layout.repeatPolicy = def.repeatPolicy;
  if (def.activators) layout.activators = def.activators;
  return layout;
}

export const CLASSIC_LAYOUTS: Layout[] = CLASSIC_DEFS.map(classicLayout);
