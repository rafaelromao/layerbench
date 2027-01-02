# LayerBench: agent notes

## Pull request titles

Open pull requests against `develop`, the default branch; `main` is the last release, and only a
release moves it ([CONTRIBUTING.md](CONTRIBUTING.md#releases)).

The title of a pull request into `develop` is a Conventional Commits header, `type(scope): description`
(`!` before the colon for a breaking change), with a type and a scope from the lists in
[CONTRIBUTING.md](CONTRIBUTING.md#pull-request-titles); the `pr-title` check fails any other, and
`develop`'s ruleset (`.github/rulesets/develop.json`) merges nothing until it passes, with CI's build
and tests, by a squash only, and a setting of the repository ([CONTRIBUTING.md](CONTRIBUTING.md#merging))
makes the squash take the title alone. Release Please reads the next version and the changelog from
it. Name the pull request that way when you open it, with a scope from the list, none if none fits.
The pull requests the sign-in server opens have their titles written by `libraryPull`
(`packages/core/src/convention/library-title.ts`):
no dialog takes one, and `createPull` refuses a title the rule does not accept. A new part of the
code gets its scope in `PULL_SCOPES` (`pr-title.ts`) and in CONTRIBUTING.md, in the same pull
request.

## Default layers

Read this before changing how symbols, digits or accents are spread over the default layers
(`packages/core/src/layouts/templates.ts`, `small.ts`). The full tables, as the user sees them, are
in [docs/guide/editing.md](docs/guide/editing.md#default-layers). Update the tables there whenever a
rule here moves a key, and keep `templates.test.ts` asserting each rule.

- **Who has them.** A layout a user makes with **New layout** can start with Numbers, Symbols and
  Accents (`defaultLayers`, `newLayout` in the app, `withNewLayoutDefaults`). A bundled layout is
  its author's design, with no layer its author does not define (Romak's Numbers and Symbols are
  its author's too, from his Magic Romak keymap: see below).
- **The layers.** Numbers, Symbols and Accents. Extras exists only on a board that needs it: one
  that lacks keys for what Numbers and Symbols carry, or for Accents' 30 keys. Extras comes on while
  Numbers and Symbols are both held: both inner thumbs, in either order, Symbols' left inner thumb
  holding Numbers there too. Each layer spans at most 34 keys.
- **A bundled layout is its author's design.** Its definition (`ClassicDef`, in `classic.ts` and
  `small.ts`, or, for a layout added or changed from the app, a document in `documents/`, listed
  in `documents.ts`: see below) writes what its source (its `link`, its author's keymap or
  firmware) publishes, but
  for Romak, whose Numbers and Symbols come from its author's Magic Romak keymap (below): the
  letters and marks of the base layer, the thumbs (a space key on the outer left thumb where the
  source leaves them to a space bar), the combos, and the layers the author's keymap defines past
  the letters. Romak, Magic Romak, Magic Sturdy, Enthium, Hands Down Neu, Gold, Promethium and
  Vibranium, RSTHD, T-34, Finch, Cem Aksoylar's Colemak-DH, Ben Vallack Piano and Bird define layers:
  they get no default layer and no Accents combo. Numbers and Symbols are written in `layers` by the ids
  `num` and `sym`, the keys that hold them in `holds` (a document holds them on those keys' own
  bindings), and the author's combos for symbols, digits and accents in `combos`; `drawn` in
  `small.ts` lays a layer out as the author draws it. Copy only
  what the keymap types, on the keys the board has: what the author's design lacks, the layout
  cannot type, left for an edit in the app, and `templates.test.ts` pins it (`UNTYPED` for a layout
  with Numbers or Symbols, `TYPES` for one with neither, and by language `LACKS`) for a layout
  written in code. A change proposed from the app turns one into a document (README → Bundled
  layouts) and its file is what is reviewed then: nothing of it is pinned any more, for the edit the
  app offers is one that types a key more, and the lists and tables of the tests name a layout once,
  written in code or not, so that change leaves them passing. Tests of the engine take their
  examples from fixtures (`fixtures/boards.ts`, and Qwerty built from its definition in the test,
  `apps/web/src/test/qwerty.ts`) rather than from the keys of a bundled layout, which a change may
  move; the golden set (Qwerty, Romak, Magic Romak) is the exception, as the reports pin it.
  Keys that type
  nothing the analysis counts, holds onto layers that type nothing, a toggle to a layer a hold
  reaches too, modifiers held on a layer's keys and dead keys the analysis cannot compose stay out. Their layers count toward their category, as any layer of their own
  (`hasDefaultLayers` in `templates.ts`): Hands Down's four are Special by the `z` and `q` on their
  Symbols, a second alpha layer, and their `œu` combo, a macro, and Enthium by the letters on its
  Numbers and its Symbols' macro. Every other layout is its letters and marks alone, as its source
  has them, on the board LayerBench has it on; a layout with a Shift also types the US Shift pair of
  a mark or digit it has no way of its own to type (`shiftPairs` in `compile.ts`), as on a real
  keyboard. Hands Down Neu is written from its author's current firmware: its Numbers and Symbols
  layers and its base combos, and no Numpad layer, so no reachable numpad. The four Hands Down hold
  each regular punctuation mark and its shifted twin on the same physical key (`HD_SHIFT_PAIRS` in
  `small.ts`); Neu's apostrophe alone shifts to `"` rather than to `>`. Keypad usages on Symbols
  and Numpad retain their own output under Shift rather than taking the regular-key pairs or US
  fallback. Bird has its author's Symbols and Numbers, no default layer or Accents combo:
  its four thumbs are transparent Edit, space, held Shift, held Symbols; Symbols L1
  reaches Numbers while Symbols is held; its combos are c+l=v, w+m=z and m+g=q, and
  same-finger ring, middle, index top+home bracket combos on all layers. Uno's keymap has its
  digits on a number row
  and a layer of function keys, which type nothing the analysis counts; Nordrassil's author
  publishes the rest of the keymap outside its repository. RSTHD's Numbers is its author's Numpad
  one row lower, Symbols its keymap's Special layer; its number row is not copied. The guide lists
  them all
  ([docs/guide/editing.md](docs/guide/editing.md#layouts-with-their-authors-layers)).
  No code singles a layout out: each uses `ClassicDef` fields any layout may use, or is a document,
  as LayerBench saves any layout.
  - Romak models its author's write-up (rafaelromao.github.io/romak, `docs/index.md`) plus Magic
    Romak's Numbers and Symbols (the owner's decision, 2026-11-10), with `ClassicDef` fields other
    layouts use too: `rows`, `thumbs`, `special`, `layers`, `base`, `holds`, `combos` and
    `repeatPolicy`. It is written in `small.ts`, beside the keymap file it shares with Magic Romak.
    Alpha 1 is its 3x5 block, and its thumbs are Repeat, space, a one-shot Alpha 2 and
    a one-shot Shift (`sk LSHIFT`, which `classicLayout` makes `keys.shift`). Alpha 2 has the accents,
    `qu` (a macro) and `ç`, a macro that leaves the Ç extension on for the next key, and `'` `_` `_` `'`
    on its thumbs; the Ç extension has `ão` and `ões` as macros and `ã` and `õ`. The write-up lists
    one combo, `áé = à`, which Romak has on Alpha 2 (RHM and RHR), and draws no dead key, so it types
    Portuguese but for `ü` (`LACKS`). Numbers and Symbols are Magic Romak's, read from the same
    keymap file key for key, held on L0 (space) and R0 (Alpha 2) as there, each thumb keeping its
    tap; the ten keys Romak's board adds are left unset on them, so Alpha 1 shows through. The
    typing combos on Numbers or Symbols alone come with them (`º`, `ª` held, and `°` on Numbers,
    `€` on Symbols), not the command ones nor `;`, which is Alpha 1's too. Its macros make it
    Special.
    A test names each key (`Romak 34` in `layouts.test.ts`).
  - Magic Romak models its author's keymap (github.com/rafaelromao/keyboards), which has neither
    Extras nor Accents, and is built on the keymap-drawer file its author keeps for it
    (`packages/core/fixtures/romak-keymap-drawer.yaml`, a copy of `docs/img/diagrams/keymap-drawer/
    keymap-drawer.yaml` at the commit the file names). Its Alpha 1, Alpha 2, Ç extension, Numbers and
    Symbols, every key and every combo, are what the importer reads from it
    (`src/layouts/keymaps/magic-romak.json`, written by `pnpm keymap`, which
    `magic-romak-source.test.ts` keeps equal to the import). The file draws 26 combos, and the
    layout types with ten (`TYPING_COMBOS`): `;`, `à`, the five dead keys, `€`, `°` and `º` (`ª`
    held); the other 16 have `role: 'command'`: on the keyboard, drawn in Combos, never pressed by
    the analysis (`-` `:` `?` `!`, Numbers' `g` `j` `k` `|`, and Alpha 1's eight letter chords, which
    Alpha 2's keys type). The file draws no `¿` or `¡`, so Magic Romak has none. `small.ts` adds only what keymap-drawer has no field for, and the
    test names each key: the adaptive `h`/`v` and alt repeat, the sentence space and morph on the
    thumbs, caps word on the shift key, the accents as macros that tag the press, `qu`, the hold
    that types `ª`, and the keymap's 30 ms combo timeout. When the keymap changes, copy
    the file again, run `pnpm keymap`, then `pnpm goldens`.
- **Languages are the author's; the editor measures the rest.** A definition's `languages` are the
  ones its source states, by a page, a keymap or a corpus: a corpus of a language counts as the
  language, and a layout whose source states none is for English (`DEFAULT_LANGUAGES` and
  `declaredLanguages` in `lang/profiles.ts`). In the Library (its Languages filter, counts and
  chips, and the layout it sends to join the bundled ones) and in Compare's chips a layout that
  names none is read as English; the editor, its chips included, and Measure
  languages read the list as written. New layout and the text and keymap-drawer imports start
  with `['en']`; a JSON document keeps its own. Every bundled layout names at least one.
  `lang/performance.test.ts` pins the list of every layout written in code (`STATED`; a layout
  that became a document carries its own) and that the
  layout types every letter its languages need (`lang/coverage.ts`, `lang/profiles.ts`): Romak and
  Magic Romak state Portuguese and English, and type `à` by a combo. A layout added as a document
  carries the languages it was saved with. **Measure languages**, in Settings in Analyze, adds each language a
  layout types and performs well in: its Effort on the language's news text (`LANGUAGE_CORPORA`, the
  Library's settings) is in the better half of the bundled layouts' (`performsWell`). The browser
  analyzes the layout in hand once a language and counts the stored Efforts below its own;
  `pnpm languages` writes those, the bundled layouts' Efforts on each language lowest first, to
  `lang/efforts.json`, and a test fails when the file drifts, so run it after a change that moves a
  layout's Effort or adds or removes a layout. The tests that measure the Efforts are one file a
  language (`lang/performance-<tag>.test.ts`), so they run in parallel; `performance.test.ts` fails
  when a language has none.
- **The 24-key core is Magic Romak's keymap** (github.com/rafaelromao/keyboards, `numbers_layer` and
  `symbols_layer`). Numbers is a keypad on the right, with the brackets and the arithmetic beside
  them on the left; brackets on Numbers stay on the left hand. Every board with a bottom row gets
  the same core, so the muscle memory carries over, but for a pair half that leaves its key (see
  Pairs); a board with no bottom row, as the 18-key preset, has tables of its own
  (`NUMBERS_NO_BOTTOM`, `SYMBOLS_NO_BOTTOM`).
- **Every default-layer symbol is its own `kp`**, on one key, never the `shifted` half of another:
  this is the authored layout policy, not a simulator limitation. Fold mode keeps modifier-dependent
  producers of distinct lowercase characters and symbols, and counts their physical modifier
  presses.
- **Thumbs.** A layout's thumbs are its author's, a space key on the outer left thumb where its
  author leaves them to a space bar. Where its keymap holds a layer on a thumb, the thumb holds it
  (`ClassicDef.holds`), and keeps typing what it types: RSTHD holds Numbers on its left inner thumb, `e`, and Symbols on its right inner thumb,
  space, each thumb keeping its tap, where its thumbs rest and which has the lowest SFB, the left
  outer thumb sharing a finger with `e`. On a new layout the inner thumbs hold Numbers and Symbols, and
  Accents is the combo `accentsCombo`; on a row-stagger board, its one space bar (L0 and R0
  together) holds Numbers. Ben Vallack Piano taps a one-shot Shift where its keymap has Repeat, and it is its `keys.shift`; Night holds
  Shift on its outer thumbs, as its author draws them. A thumb that holds and taps nothing is still
  a `hold_tap`, its tap `none`, so the board draws its hold along the bottom, as on every tap-hold;
  `templates.test.ts` (`thumbs that only hold`) checks every bundled layout.
- **New layout mods.** New layouts with default layers hold left Gui, Ctrl, Alt and Shift on each
  home row from the pinky inward, preserving taps; an empty start holds them with no tap. The right
  outer thumb taps a one-shot Shift, or the Symbols thumb does on a board with one thumb per hand.
  ANSI and ISO get the home row mods alone. The Accents combo keeps its keys.
- **Home row mods.** A bundled layout holds home row mods only where its author's keymap does, and its
  definition gives them (`ClassicDef.homeRowMods`, applied by `withHomeRowMods`); each key keeps
  typing what it types, a letter or not, and one with nothing on it, or holding something already,
  does not. Both hands hold the left modifiers, as the right Alt is AltGr; a capital takes either
  Shift. Magic Romak holds its keymap's home block mods, which its file draws:
  Ctrl, Alt and Shift from the ring finger in, Shift with Gui on F and C, and Gui on P and the magic
  key. The keymap's pinkies hold its Shortcuts layer, and `,` and `.` hold to move the cursor: a layer that
  types nothing, and editing, both left out. Magic Sturdy, the four Hands Down with their authors'
  layers and Ben Vallack Piano hold their authors' too (`STURDY_MODS`, `HD_MODS`, `PIANO_MODS`), as
  their keymaps hold their layers on the home row. A document carries its own in its JSON. In the
  Shift case mode Shift is part of the word: a capital, or any character typed with Shift, takes it
  from the cheapest press that gives it. Fold mode also makes this choice for distinct symbols,
  lowercase letters and shifted dead-key accents; the same search applies to modifier-dependent
  layer activators. The choice is among the left or the right Shift, any key or combo, held or
  one-shot, ranked as any way of
  typing it (`cheapest` in `resolver.ts`, which tries the presses `holdMod` finds, each time the way
  asks for Shift on its own, by `shiftPicks`, where `shiftKeysOffered` counts more than one). The
  one-shot Shift keys are one press, the others standing in for it (`offerShiftStandIns`), so which
  of them the word taps is chosen with the whole word at its end, as a layer key is (`chooseKeys`);
  a held Shift, or a combo, with the word so far. Never
  a key it presses, the one that reaches its layer included, nor held on a thumb of a hand whose
  thumb presses one, nor a key that holds other modifiers with it; on a tie the shift key,
  then a thumb, then the other hand's, then the typing hand's. A declared `typingRules.shift` takes
  the first way some key gives, and the cheapest key of that way. With no key that gives Shift, it
  types no capital there. Its effort is cyanophage's grid, thumbs free, never the rule set's.
- **No layer that types nothing.** No bundled layout reaches a layer of functions, media or
  macros, by a hold or a key: an author's keymap's own such holds are left out, as Magic Romak's
  are. `templates.test.ts` checks that every layer of every bundled layout types something
  (`layers that type nothing`).
- **A layout is only what the editor can make.** A key that does what the analysis does not
  simulate (Escape, Enter, Backspace, Tab, a layer LayerBench lacks, as T-34's Shortcuts) is
  `trans`, as a key left unset is, and under a hold a tap of `none`. This holds for the bundled
  layouts (`TRANSPARENT` and `NOTHING` in `classic.ts`) and for what the keymap-drawer import makes
  (`readLegend`). The import writes what making it in the editor would: no description, unset keys
  left unset, combos with the editor's layers and timing (`freeComboId`). Nothing in the app, the
  guide or the code calls a key or layer imported; the Import button is the one word for it.
- **A held thumb blocks its hand.** On a layer every way onto which holds a thumb key of one hand
  down (`mo`, `lt`), that hand's thumb keys get no binding: the thumb is busy holding. Numbers and
  Symbols each block the hand holding them, and Extras, both held, every thumb. The held keys
  themselves show as `held`. `blockedThumbs` finds them; the analysis types nothing on them, and `templates.test.ts` fails for
  a bundled layout or a board's defaults with a binding there. An author's layer leaves those keys
  empty too. What finds no finger key goes on Accents' thumbs, Accents being one-shot.
- **Accents ranking.** Accents has the dead keys, the letters no accent makes, and the accented
  letters the texts use most, each a key of its own. The most used go on the cheapest keys, in
  groups that are easy to remember. A layout that types its vowels with the left hand gets Accents
  mirrored. The measurements are in
  [docs/research/accents-layer.md](docs/research/accents-layer.md).
- **Pairs stay together.** The brackets `()` `[]` `{}` `<>` `«»` and the look-alikes `; :`, `? ¿`,
  `! ¡` share a layer, side by side: neighbours in a row, or in a column, as `«` above `»` in
  Symbols' left inner column (`SYMBOL_PAIRS`). Extras puts each pair in a row. A pair that can't
  stay together on Numbers or Symbols goes to Extras whole. The half that had a key leaves it, and
  that key on Symbols takes the most used symbol that has no key. The keymap's own core splits
  `/ \`, `- _` and `+ =` (`CORE_SPLIT_PAIRS`). That is deliberate: the core matches the keymap, and
  those three are exempt. A layout that keeps its author's layers keeps its author's pairs as they
  are, together or apart.
- **Extras starts on the prime keys.** It takes what has no key in `EXTRAS_ORDER` (the pairs, then
  the single symbols, most used in the texts first). Each goes on the prime keys still free
  (`primeKeys`): the lowest Effort cost, the home row first among keys of equal cost. The keys of
  Accents a board lacks follow, each beside its place on Accents. What still has no key goes on
  Accents' free keys. Extras never takes a thumb key (see A held thumb blocks its hand). On a board
  with no bottom row, every finger key is taken: `=` and `ı` go on Symbols' thumbs of the hand
  holding Numbers, `=` where space would be.
