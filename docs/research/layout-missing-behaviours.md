# Adding the essential behaviours the existing layouts lack

Research for the ticket [How can existing layouts gain the essential behaviours they lack?](https://github.com/rafaelromao/layerbench/issues/483)
on the map of the training module. Done on 2026-12-28, on `develop` at `ce4facd`.

**Corrected the same day**, after every author's own keymap was read. The first version said that
Bird's author publishes letters alone and that Nordrassil's does not say where its mods are. Both
publish a keymap, and so does Hands Down Neu's author. The decision that followed is to copy what the
authors publish and add nothing of LayerBench's to a bundled layout, so the standard addition below was
measured but not chosen. The work is in
[the tracking issue](https://github.com/rafaelromao/layerbench/issues/493).

## Answer

- **Shift is the widest gap.** 27 of the 35 bundled layouts have no key that gives it, so they type no
  capital. 24 type no digit, and 23 of those are one layer of letters and a few marks.
- **Eight authors do publish a Shift that LayerBench leaves out**: Cem Aksoylar's Colemak-DH, Finch,
  T-34, Enthium, SNTH, Bird, Nordrassil and Hands Down Neu. Adding it follows the rule `AGENTS.md` already
  has. The last three publish digits and symbols too, and RSTHD's author publishes digits.
- **The 23 with one layer can all take the same small addition**: Shift held on the two index fingers' home
  keys, Numbers on the left inner thumb, Symbols on the right inner thumb. In a trial on every
  layout, no key an author placed changed what it types.
- **The addition is LayerBench's, not the author's**, so it does not belong in the layout's
  definition. A variant already holds exactly this: a changed layout kept beside its base, which stays
  as its author made it.
- **LayerBench has been here before.** Every bundled layout was given the default layers on
  2026-10-08, and they were all taken out on 2026-11-09. What was wrong then is what to avoid now.

## What each layout lacks

"Essential" here is what everyday English needs: Shift, the digits, and the common marks. Accents
count only for a language the layout is for. Only Romak and Magic Romak name one past English, and
both type it.

| Lacks | Layouts |
|---|---|
| Nothing essential (7) | Romak, Magic Romak, Hands Down Gold, Promethium and Vibranium, Magic Sturdy, Ben Vallack Piano |
| Shift only (4) | T-34, Finch, Cem Aksoylar's Colemak-DH, Enthium |
| Shift and digits (1) | RSTHD |
| Digits and most symbols (1) | Night, which holds Shift on its outer thumbs |
| Shift, digits and most symbols (22) | Qwerty, Dvorak, Colemak, Colemak-DH, Graphite, Gallium, Canary, Sturdy, APTv3, Hands Down Neu, Dusk, Recurva, Focal, Nerps, Engram, Sunlight, SNTH, Aptmak, Bird, Bird 30, Nordrassil, Uno |

A few symbols are missing even from the first two rows: Magic Sturdy, Finch and Cem Aksoylar's have no
`?`, for one. The guide's table of
[layouts with their authors' layers](../guide/editing.md#layouts-with-their-authors-layers) lists them.

**The default layers have the same gap.** They give a new layout Numbers, Symbols and Accents, but no
Shift: a Qwerty made with them types no capital either.

## What the authors publish

Read in each author's own repository, at the commit linked.

**A Shift on keys the board has, left out of the definition:**

| Layout | Where its author puts Shift |
|---|---|
| Cem Aksoylar's Colemak-DH | [held on `t` and `n`](https://github.com/caksoylar/zmk-config/blob/83a27b5b313c63299af90b788ecbd00f531dafd9/config/includes/3x5.dtsi), the index fingers' home keys, with Alt, Gui and Ctrl further out |
| Finch | [held on `c` and `u`](https://github.com/grassfedreeve/zmk-config-akohekohe/blob/1ede30b347d1236acefb29b73fe3a4ccf1a1dee3/config/akohekohe.keymap), the pinkies' home keys, and one-shot on the combos `r s` and `a i` |
| T-34 | [combos `d b` and `/ l`](https://github.com/treeman/qmk_firmware/blob/0a2dc1ef4cc588accf1e7639bffd98cac3e9f47a/keyboards/ferris/keymaps/treeman/combos.def), Shift while held |
| Bird | [on the right inner thumb](https://github.com/jcmkk3/zmk-config/blob/e9a3312f4f64932fd34e3a63e1e52294e66ce39c/config/base.keymap), in a keymap for the board LayerBench has it on, with Symbols, Numbers, and `v`, `q` and `z` on combos |
| SNTH | [on the second right thumb](https://www.reddit.com/r/KeyboardLayouts/comments/18jefux/snth/), beside space, in the drawing of its post: six thumb keys, `-` `;` `r` on the left |
| Nordrassil | [held on `e` and `r`](https://pastebin.com/j0pfKzBR), the middle fingers' home keys, in the keymap its README links, with symbol and number layers |
| Hands Down Neu | [held on `t` and `a`](https://github.com/moutis/HandsDown/blob/e8f532f62cf8e0537138aad3c75703cf705703dc/layouts/hd/nu-config.h), the index fingers' home keys, in a later version whose `j`, `q` and `z` are elsewhere |
| Enthium | [on the outer bottom pinky keys](https://github.com/sunaku/glove80-keymaps/blob/f3594ac0f04d9de478a980340abd7f6692181424/keymap.json), one-shot when tapped, which its definition leaves unset; held on the index fingers' home keys too |

**On keys the board does not have:**

- [RSTHD](https://github.com/xsznix/qmk_firmware/blob/51dd56fda024254859bb273a3f00854a94701389/keyboards/ergodox_ez/keymaps/rsthd/keymap.c)
  has Shift on the outer pinky columns, and digits on a number row and on a Numpad layer held by a
  thumb key. That layer fits the board a row lower. The home row of its Special layer is Shift and `1`
  to `0`, in order.
- [Uno](https://github.com/gkbd/qmk_firmware/blob/d773e256b932f0b97d40d96513d15213e7ed3425/keyboards/idobo/keymaps/gkbd_uno/keymap.c)
  has a one-shot Shift in the middle columns, and digits on a number row.
- [Engram](https://github.com/binarybottle/engram-2021/blob/a38c12387284685108fa0fef9ddb7f882290fc88/README.md)
  has a number row with a symbol of its author's choice on each digit. It also gives its six middle
  keys a second mark under Shift: `'(` `")` `,;` `.:` `-_` `?!`. Those keys are on the board, so with
  a Shift the author's own marks could be added too.

**Left to the typist:**

- Night's author [says so](https://github.com/va1orance/valorance-website/blob/dd860f25ed8b138452032779be5dc57f78bc54bd/night/design.html):
  symbols are better placed to suit each person, and the ones drawn on Night are placeholders.
- The repositories of Dusk, Aptmak, APTv3 and Focal give letters and marks alone, and so do the pages of
  Sunlight and Sturdy.

Graphite, Gallium, Canary, Recurva and the two Colemaks are published for an ordinary keyboard, with
Shift and the number row where Qwerty has them: keys the 34-key board lacks. [The post of
Nerps](https://www.reddit.com/r/KeyboardLayouts/comments/tpwyjc/) gives letters and marks alone, in one
version for an ordinary keyboard with angle mod, which LayerBench has, and one for column-staggered
boards.

**Where authors put a held Shift.** Of the thirteen bundled layouts whose author has Shift on a finger's
home key or a thumb, seven hold it on the index fingers: the four Hands Down, Magic Romak, Cem
Aksoylar's and Enthium. Magic Sturdy and Nordrassil use the middle fingers, Finch the pinkies, and
Night, Bird and SNTH the thumbs. The index finger is the nearest there is to a standard.

## What went wrong the last time

| Date | Change |
|---|---|
| 2026-10-08 | Every bundled layout gets Numbers, Symbols and Dead keys (`7049111a`) |
| 2026-10-18 | They also share one set of thumbs, and lose every base-layer mark but `' , . ;` (`ac551c07`) |
| 2026-11-09 | All of it is taken out: a bundled layout is what its author published (`d6caf72e`, `2c98d648`) |

Read together, the commits undo three things: additions written into the definitions, where nothing
told them from the author's keys; authors' own marks and thumbs changed to make the layouts alike; and
Library numbers that moved with both. The Numbers and Symbols layers themselves stayed, for new
layouts.

## The standard addition, tried on every layout

Each step is skipped where the layout already has what it adds:

1. **Shift**, held on both index fingers' home keys.
2. **Numbers**, held on the left inner thumb.
3. **Symbols**, held on the right inner thumb.
4. **Accents**, on its thumb combo, only for a language that needs it.

Steps 2 to 4 are the default layers in the places **New layout** gives them, so what a person learns
on one layout holds on all. A key that typed something still types it when tapped.

Steps 1 to 3 were run on the 23 one-layer layouts with the engine: 100,000 symbols of the English news text on the
Layouts Doc rules. The first three rows are the Library's settings, and the last reads the text with
its capitals, digits and symbols. Steps 2 and 3 used the `withDefaultLayers` that was deleted in
November, with its Accents taken out.

| | Before | With Shift | With Shift, Numbers and Symbols |
|---|---|---|---|
| Keys whose tap changed, of those the author placed | | 0 on all 23 | 0 on all 23 |
| Effort | | the same on all 23 | from -0.1 to +0.5, and +2.3 on Graphite |
| SFB, in points of a percent | | the same on all 23 | from -0.010 to +0.082 |
| Text it cannot type | 5.5% to 6.9%, and 2.2% on Night | 1.5% to 3.0% | 0.01% |

The numbers move only because the layout now types `'`, `-` and other marks it used to skip.

On 15 of the 23 an inner thumb had nothing on it, and the addition fills it. On the other eight it only
adds a hold.

**The four authors' own Shifts**, tried the same way, take the text left untyped from about 4% to
0.46% (Cem Aksoylar's), 0.43% (Finch), 0.16% (Enthium) and 0.01% (T-34). Effort, SFB and category stay
as they are. T-34's combos were modelled as a one-shot Shift, since the analysis lets a combo go as
soon as it is pressed.

**One side effect.** Without Accents, Bird turns from Thumb Alpha to Special: its small board needs
Extras, which carries `qu`, and the category leaves the default layers out only on a layout that has
Accents (`hasDefaultLayers`).

RSTHD was given Shift only. It holds Symbols on both inner thumbs, so Numbers would need a place of
its own there.

## Where the addition could live

| | In the definition | As a variant | Only while training |
|---|---|---|---|
| The author's design stays as published | no | yes | yes |
| Library numbers and ranks | move | stay | stay |
| `AGENTS.md`, the guide and the pinned tests | change | stay | stay |
| Can be edited to match a real keyboard | by proposing a change | yes | no |
| Used by Analyze and Compare too | yes | yes | no |
| New to build | little | one action that makes the variant | a second kind of layout, for one page |

A variant needs no new kind of document ([ADR 0004](../adr/0004-a-variant-is-a-document-that-names-its-base.md)).
Importing layers from another layout, new in Analyze, brings Numbers and Symbols across today, but not
the keys that hold them, nor Shift.

## Decided

By the owner, on 2026-12-28, in [the tracking issue](https://github.com/rafaelromao/layerbench/issues/493):

1. Copy into each definition what its author's keymap has for keys the board has: nine layouts.
2. Move a layout to a bigger board where its author's keys need one: SNTH to 36 keys, for its thumbs;
   RSTHD, Sunlight, APTv3 and Sturdy to 42, for their outer column; Qwerty, Dvorak, Colemak,
   Colemak-DH, Graphite, Gallium, Canary, Recurva, Engram and Uno to 58, for their number row too.
   Letters, marks and thumbs that differ from the author's are corrected with it.
3. Add home row mods and a one-shot Shift to the default layers, for new layouts.
4. Add nothing of LayerBench's to a bundled layout, in its definition or as a variant.
