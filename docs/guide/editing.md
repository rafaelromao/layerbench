# Editing a layout

A layout is edited where it is analyzed, in **Analyze**. The editor's tabs, **Board**, **Layers**,
**Combos**, **Special Behaviors**, **Typing paths**, **Configuration** and **Export**, hold everything
there is to edit. The key hint and **A word, typed** are above the board. The board shows one layer
at a time, with the layer navigator under it, and a **Legend** button at the right of its **Board**
heading opens the list of numbered keys in a popup. At a desk the board has the page's width until
something is selected; the selected key's editor then opens beside it. The **Summary** is under the
board, as wide as it, and the rest of the numbers are below. On a phone,
or a tablet held upright, there is one column: see [On a phone](#on-a-phone).

Tap or click a key to select it. Its editor says what the key does and lets you change it; what the
key adds to the numbers is in **Key Numbers**, between the board and the **Summary**, or in a popup
on a phone, opened by
**Key Numbers** in the **Summary**'s heading. Tap or
click the board between the keys to put the selection away, cancel a swap or a
[missing key](#missing-keys) tapped, or clear an outline; the end of a drag or a swipe does not,
though a key dropped on another puts the selection away itself.

1. **Select a key** on the board.
2. **Choose what it does** from the tiles: *Symbol*, *Layer*, *Modifier*, *Tap-hold* and so on.
3. **Fill in the rest**, such as the symbol it types, the layer it reaches or what a hold does.

Every change is kept as you make it, so there is nothing to apply. **Undo** (↶) and **Redo** (↷)
step back and forth through your changes on every tab. They are in the **Summary**, to the right
of the languages above the metrics, at every width. With them is
the **last change**: Effort and SFB before and after the last edit, **Undo** or **Redo**, and the
characters of the text the layout no longer types, or types now. Read those with the numbers: a
word with a character the layout cannot type is left out of them, so a letter lost can make both
numbers lower. **Save**, beside the
layout's name at the top, keeps it in **Library**, and until then the name is marked *unsaved* and
**Cancel** beside **Save** gives the layout back as it was opened or last saved, in one step that
**Undo** takes back. On a
layout that is not yours yet, such as one that comes with the app, the first **Save** makes a copy
in your custom layouts and asks what to call it, or, on one that comes with the app or a community
layout, [proposes your change](saving.md#proposing-a-change) to it; after that, **Save** keeps your
edits to the copy. A layout's link follows its name: rename one already in **Library** and save it,
and it moves to a link of its new name; a link of the old name opens nothing. **Save as copy**,
beside **Save**, saves a copy of the layout as it is now under a name you give and opens that copy,
on any layout, yours or not: see [Saving as a copy](saving.md#saving-as-a-copy). **New variant**,
beside the picker under it, keeps it as it is now beside the layout itself, as a variant of it, and
opens that: **Save** then saves over the variant, and **Promote**, in the place of **Save as copy**,
makes a custom layout of it: see [Variants](saving.md#variants).

The address follows your edits too: a moment after each one, the link holds the layout as it now
is. Reload the page, go back to it, or leave for another view and open **Analyze** again from the
menu, in the same tab, and the edits are still there, still unsaved, and saving them saves the layout they are edits of rather than a copy beside it. Opened in
another tab or browser where that layout is saved, the same link is that layout with its edits,
marked *unsaved*, and **Save** saves over it. Once saved, the link still carries the layout whole,
so it can be sent; opened where that layout is saved and unchanged, it is the custom layout again.
A layout opened from **Open in analyzer**, or from someone's link, is not in **Library** until you
save it, and its first **Save** asks for a name, unless it is one of your custom layouts: a link or
JSON that carries the id of one saves over it. Picking another layout from **Layout** asks first when there is
something unsaved.

**Settings**, in the bar at the top, holds the layout's author and description, its **Link** to
where it comes from (optional; an address starting `http://` or `https://`, which the Library shows
on its card), the languages it is for, with **Measure languages**, which adds those it performs well
in ([how](analyzing.md#sorting-and-comparing)), and the choices the numbers are worked out with:
**Corpus**, **Mix with**, **Rules**, **Counts**, the **Sample**, the feature switches, **Space** and
**Shift**, the same as in every view that analyzes, and whether the board draws its combos. The line
beside **New variant** says what is chosen; a phone has no room for it. A feature switched off
changes the numbers only: the keys are edited as written.

## Numbers while you edit

Every number follows each edit: the summary, every card under it, the heat and the characters the
layout cannot type. Swapping two keys shows an estimate at once, worked out from the text already
typed, marked *estimate after swap* until the layout is typed again; any other change is typed
again straight away, and the numbers say *updating…* meanwhile. A larger **Sample** gives steadier
numbers, a smaller one quicker updates.

The selected key's [own numbers](analyzing.md#a-keys-numbers) on the layer shown open in **Key
Numbers**, right above the **Summary**, or, on a phone, in a popup opened by **Key Numbers**.

## Choosing what a key does

The tiles under the editor's moves are the kinds of key. The lit tile is what the key is now, and
choosing another turns it into that kind, keeping what it can: a symbol stays the symbol when the
key becomes a tap-hold.

| Tile | The key |
|---|---|
| Symbol `a` | types a letter, digit or symbol |
| Layer `Nav` | reaches another layer: while held, for one key, until pressed again, for good, or until the word ends |
| Modifier `⇧` | is Shift, Control, Alt or Command, held or for the next key only |
| Tap-hold `a/⇧` | does one thing when tapped and another when held |
| Repeat `⟳` | presses the key before it again |
| Adaptive `✦` | types something that depends on the key before it |
| Macro `⋯` | types several things in one press |
| Transparent `▽` | lets the layer below show through |
| Nothing `∅` | does nothing |

The tiles after them are the rest: alt repeat, tap dance, morph, caps word, sentence space, Unicode
and dead key.
[Special keys](special-keys.md) explains each of them. On a phone they wait under **More**, which
then shows the kind chosen from them.

A momentary layer key has an optional **Only while** control. Name a layer there and the momentary
layer comes on only while that one is on, for the whole hold, not just its first key. Left unset, the
key holds as it always does. If the named layer switches off while the key stays held and comes back
on, the momentary layer comes back with it. The hold of a tap-hold has the same control, the hold
being a layer key like any other.

A kind that needs a ZMK module says so under its controls, and links the module;
[In ZMK](special-keys.md#in-zmk) lists what ZMK runs each kind with.

### Parts of a bigger key

A tap-hold has a tap and a hold, an adaptive key has a branch for each key it follows, and a tap
dance has a binding for each number of taps. Each part has its own small choice of kind, with that
kind's controls under it, so a hold can reach a layer while the tap types a letter, or is an
adaptive key. A hold can be anything a tap can — a layer key of any kind, a modifier, a symbol, a
macro, an adaptive key — except another tap-hold, and the analysis presses it held when that is the way to
type what it does.

### Keys the layout already has

**From this layout** offers the keys the layout already uses, its adaptive keys and alt repeats
first and then its symbols, layer keys and modifiers, to put on the selected key in one tap. **All**
shows every one of them.

### Typing a binding

**Or type** takes a binding written the way ZMK writes one. On a selected key you can simply start
typing, and the first character goes straight into the field. `Enter`, or leaving the field,
applies it; `Escape` leaves the key as it was. Starting with `&` lists the behaviours that fit.

| Type | The key |
|---|---|
| `ç` · `ão` | types that |
| `&kp A` · `&kp N1` · `&kp LS(COMMA)` | a key press, by keycode |
| `&lt 1 a` · `&mo 2` · `&sl 3` · `&to 0` · `&tog 1` | layer taps and switches |
| `&sk LSHIFT` · `&kp LSHIFT` | a one-shot modifier, and a held one |
| `&macro ão` · `&macro ão then 1` | a macro, optionally turning on a layer after it |
| `&trans` · `&none` · `&key_repeat` · `&caps_word` · `&sentence_space` | the rest |

A layer can be named by its name or by its number as ZMK counts them. A trailing
`tag:name` gives the key a tag that adaptive keys can match on. Under the default `symbols` host
locale a keycode becomes the symbol it types: `&kp N1` is `1`, and shifted `!`.
On a symbol layout with Shift, the Shifted symbol field of a mark or digit hints at its US pair,
where the layout does not type that character itself.
The hint is not saved as part of the key, and the board draws only the pair the layout writes.
Write a Shifted symbol to override the pair, even the same symbol to leave it unchanged by Shift.

Some keys hold more than this syntax can write, such as an adaptive key's branches or a tap-hold
with its own timing. For those the field starts empty and says so; the controls above still edit all
of it, and a binding typed into the field replaces it.

## Moving keys around

Drag a key onto another to swap the two. Hold `Alt` while dropping to copy it instead.

The same moves work without dragging, and come first in the editor, above everything else.
**Swap with…** and **Copy to…** ask you to tap the other key, on the same layer or on another:
turn the board to it before tapping, and the two keys trade layers, or the copy lands there. A key
with no binding of its own takes along what it does on its layer, its layer's default, and a
*Transparent* key taken to the base does *Nothing* there, with no layer below it to show through.
**Send to layer…** puts a key at the same place on another layer, picked from a list.

Tapping **Swap with…** or **Copy to…** scrolls the page so that the whole board is in view, the keys,
the layers under them and the note that says what is armed, ready for the tap on the other key. On a
phone, where the editor opens under the board, or at a desk, with the page scrolled down to the
numbers, that is a scroll by as little as it takes, and none when the board is already all there;
a board taller than the screen is shown from its top. Every other button or card that waits for a
tap on the board does the same: **Pick again on the board**, **New combo**, a missing key tapped, a
combo or a use picked in the Combos or Special Behaviors strip, and **▶ Play** or a press picked in
**A word, typed**.

Once a move lands, by a drop, by tapping or from the list, nothing is left selected and the board
has focus again, on the key where the move landed: select the next key from there, and on a phone
the board comes back into view. One **Undo** takes the move back. **Undo** and **Redo** leave what is
selected as it is: they open no editor, keep the one open while its key or combo is there, and never
scroll the page. Only taking back a **Cancel** beside **Save**, or a layout loaded over this one, may
close a combo's editor. A swap or a copy cancelled before you tap the other key, with `Escape`,
**Cancel** in the note under the board, or by tapping the same key again on its own layer, leaves
that key selected and the layout as it was. On another layer, the same key is the other key.

`Delete` on a selected key makes it do nothing (*Nothing* `∅`), on any layer, rather than let the
layer below show through; **Clear**, at the foot of the editor, does the same for a key with a
binding of its own, and is greyed out on one that takes its layer's default.

### Several keys at once

Shift-click a key to select it beside the ones already selected, and again to take it back out; on
a phone, rest your finger on it and lift. With more than one key selected, the editor gives way to
what can be done with all of them. First, **Send to layer…** and **Copy to layer…** put them on
another layer at the same places; **Make transparent** lets the layer below show through them, and
**Clear** makes them do nothing, as `Delete` does on any one of them. Each is one change, so one
**Undo** takes it back. **Make transparent** and **Clear** leave the keys selected for the next;
**Send to layer…** and **Copy to layer…** are moves, and put the selection away as any move does,
the board turned to their layer and focused on the first of them.

### Missing keys

Under the board, the **Missing keys** tray holds the characters the layout cannot type: those of
the text, most frequent first, then the letters the layout's language needs. Drag one onto a key,
or tap it and then tap the key, and the key types that character instead. Whatever the key typed
before joins the tray, unless another key still types it. Each placement is one change, so one
**Undo** brings the old key back, and the tray with it. `Escape` puts down a character tapped.

Warning chips mark characters mapped only on unreachable thumbs: a thumb that must stay held to
keep a layer active cannot press another key. The board marks those unavailable positions, and the
key inspector explains the restriction. Move the character to a free key or change how the layer
is reached. A one-shot or toggle that lets the thumb go does not block its other keys.

A character a toggled layer hides is typed by turning the layer off first, so it joins the tray only
where nothing does that. Leave the key that toggles the layer transparent on it, or give the layer a
key of its own that toggles it off or switches back.

## Layers

The layer navigator under the board switches between layers: ‹ and › step through them, the
layer's name is written in its colour, and the counter under it says which of how many is shown.
Swipe the board sideways to do the same on a phone, or press `←` and `→` while the navigator has
focus. The same navigator shows the layers of a card in **Library** and of each layout in
**Compare**. A key's colour says which layer it reaches.

The **Layers** tab lists them in order, one card each in a strip that scrolls sideways, numbered and
banded in the colour its keys are drawn in, and does everything else with them:

- **Rename** a layer in its name field, or double-click its name in the navigator (press and hold
  it on a phone, or `F2` on the keyboard).
- **Reorder** with the ← and → buttons, or by dragging its card. The base layer stays first.
- **Duplicate** (⧉) copies a layer, with all its keys, right after it.
- **Colour**, under the layer's name, is a row of circles, one for each colour the layer's name and
  the keys that reach it can be drawn in. Click one, or move through them with the arrow keys. The
  circle picked wears a ring and a check. **Automatic**, the first, is dashed and lettered *A*, and
  filled with the colour the layer's place in the list gives it, none for the base layer; each of
  the others keeps a shade for the light theme and one for the dark, so legends stay readable in
  both. Hover a circle for its name.
- **Remove** (✕) deletes a layer. It refuses while a key or combo still reaches the layer, and names
  each one, so nothing is left pointing at a layer that is gone.
- **New layer**, one of the last two cards of the strip, adds one at the end, named as you type in
  it or `Layer` and its number, whose keys all let the layer below show through. A layer added is
  brought into view.
- **Import layers…**, beside **Add layer**, copies layers from another layout. Pick a bundled,
  community or custom layout, or a variant, and check the layers you want. The preview shows
  their new names. A second **Symbols** becomes **Symbols 2**. You can even copy a base layer
  as a second alphabet. Your own base and thumb keys stay where they are.
- **Conditional layers**, a card each after the layers, are layers that come on by themselves while
  every layer they wait for is on, as ZMK's conditional layers: Extras while Numbers and Symbols are
  both held. **New condition**, the last card, adds one, bringing on a layer nothing else reaches
  where it can; pick the layers it waits for, up to four, and the layer it brings on.
  The base layer is always on, so it neither waits nor is waited for, a layer never waits for
  itself, and a layer that comes on by a condition is not one another waits for. A layer comes on by
  one condition at most, and by no other way: a key or combo that reaches it no longer does, and
  the panel names them. A layer later in the list, further right, is drawn over an earlier one, so
  one brought on should come after the layers it waits for; the panel says so when it does not.

### Copying layers from another layout

For example, choose **Magic Romak** and check **Numbers** and **Symbols**. The copies keep
their shortcuts to each other. The € combo works on the new Symbols. Choose Numbers alone
and R0 still types a space, but loses its hold for Symbols, even if you have a Symbols of your own.

Keys match by position ID. Extra positions on your board are transparent. A combo needs all
its keys and works only on the copies it covers. An existing combo wins if both use the same
keys on the same layer. To keep a condition, select both the layer it brings on and all the
layers it waits for. Review and accept any losses before clicking **Import**. Changing the
selection asks you to review the new list.

If the layouts use different host locales, the copy keeps keycodes that produce the same
outputs on both. Otherwise it uses the symbols the source would type. The preview flags
changes to Caps Word and adaptive keys. For example, a rule that follows `N1` may now
follow any key that types `1` or `!`. If a dead key has to become a literal accent,
an adaptive rule can see the key pressed before it. The preview names those rules too.

The copies go at the end in their original order, up to 32 layers in all. The board shows
the first copy. You decide how to reach it. On **Board**, switch to the base, pick a key,
choose **Layer** and select the new layer. To keep the key’s tap, set its hold instead.
A warning about a missing way in still lets you import.

**Undo** takes back the whole import. **Redo** restores it. The copies are part of your
draft and stay independent of the original. **Save** when you want to keep them.

### The keys that reach a layer

On any layer but the base, the keys you hold or tap to get there carry a ring in the layer's
colour, and `held` or `tapped` along the bottom: the thumb held for Symbols, the one-shot key
tapped for Alpha 2, the `ç` macro that turns on Ç extension, an alt repeat branch that arms a
layer, the thumb or both keys of the combo tapped for Accents. They are found from the layout itself, so they change as you edit: give a key something else
to do and it stops being marked, even where the layout names it as a way in. Select one, or read
the **Legend**, from the button at the right of the **Board** heading, to see where it is pressed and when.

A thumb holding a layer on can press nothing else, so on that layer the other thumb keys of its hand
are out of reach: where every way onto a layer holds a thumb of one hand down, that hand's thumb keys
type nothing there. A key that only arms, toggles or switches to the layer is let go, and blocks
nothing. On Numbers the thumb keys of the hand holding it type nothing; on Extras, Numbers and
Symbols both held, no thumb key does. The analysis counts what only those keys carry as
a symbol the layout cannot type, and the default layers put nothing on them.

Several keys can reach a layer the same way, say three one-shots for Alpha 2. Each word is then
typed with the one that suits it: the one that makes the fewest same-finger pairs with the keys
around it, two in a row first and then one apart, and then the one with less effort. The first of
them is pressed when nothing tells them apart. A key held for a layer is always pressed as found.

### Default layers

A new layout can start with more layers, the same on every board: **Numbers**, **Symbols**,
**Accents**, and **Extras** where the board needs it. Below, the left hand reads from the pinky to
the inner column (P R M I C), the right from the inner column to the pinky, and `·` lets the layer
below show through.

They are for a layout you make. A layout that comes with the app is its author's design: the
letters and marks its author places, its author's thumbs, and the layers its author's keymap defines
past the letters, with the keys and combos that reach them and the combos its author types symbols
and accents with. Nothing is added to what its author's design types: a character it leaves out, it
cannot type, until you add it in the editor. [The layouts that come with the app and have layers of
their own](#layouts-with-their-authors-layers) are listed below.

New layouts with these defaults hold Gui, Ctrl, Alt and Shift on each home row from the pinky
inward, keeping each key's tap. An empty start holds them with no tap until a letter is placed.
The right outer thumb taps a one-shot Shift; on a board with one thumb per hand, the Symbols
thumb taps it instead. ANSI and ISO have home row mods alone. The Accents combo still uses the
same keys.

**Numbers** and **Symbols** are Magic Romak's on the 24 keys most boards have. The pinky's top and
bottom keys and the inner column add what has no room there: currency and ordinals on Numbers, for
the left hand while the right types the digits, and on Symbols each mark beside its look-alike
(`;` by `:`, `¿` by `?`, `¡` by `!`), `«` above `»` in the left inner column, and Turkish `ı`
above `¿`.

Pairs stay together: the brackets `()` `[]` `{}` `<>` `«»` and the look-alikes `; :`, `? ¿` and
`! ¡` are on one layer, side by side: neighbours in a row, or `«` and `»` in a column. A board with
no key for one half moves the pair to Extras whole. The half that had a key leaves it, and on Symbols
that key types the most used symbol left without one. Magic Romak's keymap keeps three pairs apart
on the 24 keys, and so do these layers: `\` on Numbers and `/` on Symbols, `+` between `-` and `_`,
and `+` below and beside `=`.

| Numbers | P | R | M | I | C | | C | I | M | R | P |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Top | € | `\` | `{` | `}` | £ | | · | 7 | 8 | 9 | ° |
| Home | `,` | `&` | `(` | `)` | § | | · | 4 | 5 | 6 | `.` |
| Bottom | ª | `\|` | `[` | `]` | º | | · | 1 | 2 | 3 | · |

| Symbols | P | R | M | I | C | | C | I | M | R | P |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Top | · | `~` | `#` | `'` | « | | ı | `%` | `=` | `:` | `;` |
| Home | `@` | `^` | `$` | `"` | » | | ¿ | `?` | `-` | `+` | `_` |
| Bottom | · | `<` | `>` | `` ` `` | · | | ¡ | `!` | `/` | `*` | · |

`0` is on a thumb of the hand that holds Symbols: the other one, or that one's tap where it has no
other. With no thumb there, it is the inner column's bottom key, beside `1`; on a row-stagger
board, the key past `°`.

**Accents** holds the dead keys; the letters no accent makes, `ñ` `ç` `œ` `æ` `ß`; and the
accented letters the texts the app comes with use most, each a key of its own, a press less than
its accent and the letter, German's `ä` `ö` `ü` among them. `qu` is there too. With the base
layer's letters, that writes every language the app has a text for. Its 30 keys are in groups that
are easy to remember. The right hand types the accented vowels: a row for each accent, grave on top,
acute on home and circumflex below, and a column for each vowel, `u a e o i` from the inner column
out, with `^` where `û` would be. The left hand has German's letters on its home row, the tilde's
letters and `ç` below them, and the ligatures with `qu` and `ß` on top, the dead keys at the ends of
the rows. In bold, the dead keys:

| Accents | P | R | M | I | C | | C | I | M | R | P |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Top | **`** | ß | qu | œ | æ | | ù | à | è | ò | ì |
| Home | ö | ä | ü | ñ | **´** | | ú | á | é | ó | í |
| Bottom | **¨** | õ | ç | ã | **~** | | **^** | â | ê | ô | î |

`û`, `ë`, `ï` and `ÿ` are their accent and the letter. A layout whose base layer types more of the
vowels with the left hand than with the right, Dvorak say, has Accents mirrored, the vowels on the
left: what follows an accented vowel is most often a consonant, under the other hand.

**Extras** is there only on a board that lacks some of those outer keys, Magic Romak's 24 keys say.
It comes on while Numbers and Symbols are both held: both inner thumbs, in either order. It takes
what has no key elsewhere, the pairs first and then the symbols on their own, most used in the texts
first, and starts on the prime keys: the least effort, the home row first among keys that cost the
same. Each pair takes the two neighbours in a row that cost least. The keys of Accents the board has
no key for follow, each on the free key nearest its place on Accents. Extras has no thumb keys to
give, both thumbs holding: what has no room on its fingers' keys goes on a free thumb of Accents,
which comes on for one key and so leaves the thumbs free, the thumbs of its own hand first. On a new
layout on Magic Romak's 24 keys that is `^` and `î`, on Accents' right inner and outer thumbs. On a
new layout there, the symbols:

| Extras | P | R | M | I | | I | M | R | P |
|---|---|---|---|---|---|---|---|---|---|
| Top | | · | ª | · | | · | £ | · | |
| Home | ¡ | `!` | « | » | | `:` | `;` | ¿ | `?` |
| Bottom | | · | · | § | | ı | · | · | |

`?`, `!` and `:` went with `¿`, `¡` and `;`, which those keys have no room for, and on Symbols
their keys type `€` where `?` was, `°` where `!` was and `º` where `:` was. Magic Romak itself
keeps Symbols as its keymap has it, and has no Extras (see below).

The left inner thumb types space and, held, turns on Numbers. The right inner thumb, held, turns on
Symbols; held from Numbers, it turns on Extras, or Symbols where there is no Extras. Where there is
Extras, the left inner thumb held from Symbols turns it on too, so holding both inner thumbs turns
Extras on whichever goes down first. Accents comes on for one key from the base layer, by the outer
main thumbs, L1 and R1, pressed together: a combo, drawn between them. A board with one thumb a hand
presses its two thumbs, and a row-stagger board, with one space bar for both, the left ring and
middle fingers' home keys, LHR and LHM. On a board with all of Accents' 30 main keys, thumbs press
none of them, so the thumb combo is never a same-finger pair with the accent after it; on a new
layout on Magic Romak's 24 keys, `^` and `î` are on Accents' right thumbs, R1 among them. A board
without those thumbs gets the same layers arranged to fit it, and keys beyond the ones the layers
use let the layer below show through. A board with no bottom row keeps `1 2 3` on the left home row,
puts `;` beside `:` where `=` was, and `=` and `ı` on Symbols' left thumbs, the space key, which
still holds Numbers there, and the one beside it, which the right thumb holding Symbols leaves free:
no finger key is left for them, so space is typed with Symbols released there. It puts on Extras
what the bottom rows carried, and fills Accents with the dead keys, the letters of their own and the
symbols Extras has no room for, on its thumbs too; every accented letter there is its accent and the
letter. The board shows where everything went.

Where an author's keymap has a key that does what the analysis does not simulate, such as Escape,
Enter, Backspace, Tab or T-34's key for a Shortcuts layer LayerBench does not have, the key is
transparent, as one left unset is; under a hold it taps nothing, and shows only what it holds.

A layout that comes with the app has home row mods where its author's keymap holds them. Magic
Romak holds Ctrl, Alt and Shift from the ring finger in, and on the bottom row Shift with Gui under
the left ring and middle fingers and Gui under the index fingers. So do the layouts whose authors'
keymaps hold their layers on the home row: Magic Sturdy, the four Hands Down with their own
layers, and Ben Vallack Piano, its modifiers on the top row. Both hands hold the left modifiers, as
the right Alt is AltGr; a capital takes either Shift. Tapped, each key types
what it typed. They are on the base layer only. In the Shift case mode, the Shift press is part of
the word: a capital, or any character typed with Shift, takes it from the cheapest key that gives
it, the shift key, a Shift thumb or a home row Shift, left or right, held or tapped as a one-shot,
weighed as the ways to type a character are (see **Typing paths**). Which one-shot Shift key is
tapped is chosen with the whole word, as a key that taps a layer is; a held one with the word up to
its capital. It is never a key the capital presses, nor
held on a thumb of a hand whose thumb presses one, as a thumb holding Shift presses nothing else. Where two cost the same, the shift key comes
first, then a thumb, then the other hand's. With no key that gives Shift, it types no capital.

#### Layouts with their authors' layers

These layouts that come with the app have their authors' layers. Each
is drawn on the board LayerBench has it on: what its author put on keys that board lacks, a number
row or an outer column, is left out, as on its base layer. So are the keys that type nothing the
analysis counts, the holds that reach a layer that types nothing (navigation, functions, media), a
toggle to a layer a hold reaches too, a modifier held on a layer's key, and a dead key the analysis
composes nothing with (Hands Down's macron, ring and cedilla, whose combos type their letter only
when held). A key on a thumb that a held thumb blocks types nothing there. Their authors' layers
count toward their category, as any layer of their own does: Hands Down's Symbols has `z` and `q`,
a second alpha layer, and Enthium's Numbers has letters too and its Symbols types three backticks
at once, a macro, so both are Special. The last column is what each cannot type of the digits, the
default layers' symbols and German's letters; the accented letters only some dead key makes go
with `ñ` `ç` `ä` `ö` `ü`.

| Layout | Its author's layers | Reached by | Cannot type |
|---|---|---|---|
| Romak | Alpha 2, Ç extension, Numbers, Symbols | the right inner thumb, one-shot; `ç` on Alpha 2; space held, the Alpha 2 thumb held | £ § « » ı ¿ ¡ ß œ æ ñ ä ö ü |
| Magic Romak | Alpha 2, Ç extension, Numbers, Symbols | the right inner thumb, one-shot; `ç` on Alpha 2; space held, the Alpha 2 thumb held | £ § « » ı ¿ ¡ ß œ æ |
| Magic Sturdy | Symbols, Numbers | `t` or `a` held, `n` held | € £ § ª º ° « » ı ¿ ¡ ß œ æ ñ ç ä ö ü |
| Enthium | Numbers, Symbols | L1 (Tab in its keymap) held, `r` held | `&` `(` `)` € £ § ª º ° « » ı ¿ ¡ ß œ æ ñ ç ä ö ü |
| Hands Down Neu | Symbols, Numbers | space held; L1 (Backspace in its keymap) or comma held | `\` ª º « » ı ¿ ¡ ß |
| Hands Down Gold, Promethium, Vibranium | Symbols, Numbers, Numpad | space held; L1 (Backspace in its keymap) or `,` (`f` on Promethium) held; `b` (`k`) held | `\` ª º « » ı ¿ ¡ ß |
| RSTHD | Numbers, Symbols | `e` held for Numbers, space held for Symbols | `\` `` ` `` € £ § ª º ° « » ı ¿ ¡ ß œ æ ñ ç ä ö ü |
| Bird | Symbols, Numbers | right outer thumb held; left outer thumb held on Symbols | ¡ £ § ª « ° º » ¿ ß ä æ ç ñ ö ü ı œ € |
| T-34 | Swedish, Numbers, Symbols, Specials | `l ( )` toggles it; both inner thumbs, a num word; `t h` or `n a` held; R1, one-shot | € £ § ª º ° « » ı ¿ ¡ ß œ æ |
| Finch | Symbols and numbers | `e` held | € £ § ª º ° `~` `^` `"` `?` « » ı ¿ ¡ ß œ æ ñ ç ä ö ü |
| Cem Aksoylar's Colemak-DH | Symbols | the right inner thumb held | `{` `}` `\|` € £ § ª º ° `~` `"` `<` `>` `:` `?` « » ı ¡ ß œ æ ñ ç ä ö ü |
| Ben Vallack Piano | Alpha 2, Symbols 1 and 2, Numbers, Alpha 2 shifted | R1, one-shot; middle fingers held, ring fingers held, pinkies held; R0, one-shot | € § ª º ° « » ı ¿ ¡ ß œ æ ñ ç ä ö ü |

Their authors' combos type more. Magic Sturdy's type `\` and `;`. Hands Down's type the marks with
no key and the dead keys `´` `` ` `` `^` `¨` `~` on the base layer, each held for a second mark or
for the letter the accent most often makes (`é` `è` `ê` `ü` `ñ`, and `ç` `å` `ō`), and on the numpad
pairs of digits held for a symbol. No key on Hands Down Neu's board reaches Numpad, and its `q` and
`z` are on the combos `f p` and `s t`; its Shift pairs are its author's own, and its apostrophe
shifts to `"` rather than to `>`. The three siblings reach Numpad. T-34's type the digits and most symbols with a thumb and a
letter, and `å` `ä` `ö`; its Specials has the dead keys. Finch's type `{` `[` `(` `)` `]` `}`, `/`
`\` and `` ` ``, and `<` and `>`, held for arrows. Cem Aksoylar's type `(` `)` `[` `]`, `'` `` ` ``,
`/` `\` and `;`, and `!` on Symbols. Ben Vallack Piano's shifted Alpha 2 has Alpha 2's capitals and
a comma where Alpha 2 has its full stop.

RSTHD's Symbols is the Special layer of its author's ErgoDox keymap: `<` `>` and the brackets on
the left hand's top row, `:` `{` `}` on the right's, the marks of the number row on both home rows,
and `~` `_` `"` `|` and `?` `+` on the bottom row. Here `e` holds Numbers and space holds
Symbols; each still types when tapped. Numbers follows its author's numpad one row lower: `7 8 9`,
`4 5 6`, `1 2 3`, with `0` on the right inner thumb and `+ - =` and `* /` on the right outer
columns. On the 42-key board the base layer also has `=` and `'` on the right outer column and
Shift on both outer bottom keys. The number row, the numpad's function keys and the dot below `3`
are outside what is copied.

Bird's right outer thumb holds Symbols; holding its left outer thumb as well reaches Numbers.
Its inner thumbs are space and Shift. On Base, `c l`, `w m` and `m g` type `v`, `z` and `q`;
the top and home keys of each ring, middle and index finger form bracket combos on every layer.

The other layouts are their letters and marks alone, as their sources have them, each on the board
LayerBench has it on. Their
sources define only their letters, but for Nordrassil, whose author publishes the rest of the
keymap only outside its repository; Uno's keymap has its digits on a number row and a layer of
function keys, which type nothing the analysis counts. Each types the
marks its author places and nothing more, no digit and no accent, until you add them in the editor.

Nerps follows the column-staggered rows in its author's linked post. APTv3 and Sturdy are on the
42-key board, their right outer home keys
carrying `;` and `-`. Aptmak takes `;` and `/` from its author's cmini on its bottom pinky keys,
with `q` and `z` on the inner bottom keys. None of the four has a layer or a Shift of its author's:
each is its letters and marks alone, as above.

Romak is its author's write-up ([rafaelromao.github.io/romak](https://rafaelromao.github.io/romak)),
with Magic Romak's Numbers and Symbols, and has no Extras or Accents. Tapping the
right inner thumb turns Alpha 2 on for the next key: the accents `ô` `ó` `ú` `ã` `á` `é` `í` `õ` `â`
`ê`, `qu` in one press, and `ç`, with `'` and `_` on its thumbs. Typing `ç` leaves the Ç extension on
for the next key, with `ão` and `ões` in one press each, and `ã` and `õ`. The thumbs are Repeat,
space, Alpha 2 and a one-shot Shift. The write-up lists one combo, `á` and `é` together on Alpha 2,
which types `à`. Holding space reaches Numbers and holding the Alpha 2 thumb Symbols, each still
typing when tapped: the two layers are Magic Romak's key for key, with their combos `º` (`ª` when
held) and `°` on Numbers and `€` on Symbols, and the ten keys Romak's board adds left unset on them,
so Alpha 1 shows through. They keep Magic Romak's thumbs: on Numbers the right inner thumb taps
space and holds Symbols, and `0` is on the right outer thumb; on Symbols the left inner thumb taps
space and holds Numbers. Romak has no dead key, so it cannot type `ñ` `ä` `ö` `ü`.

Magic Romak is its author's keymap, and has no Extras and no Accents, as the keymap has none. Its
keys, layers and combos are read from the keymap-drawer file its author keeps for it, as the
[importer](importing.md) reads one. It keeps its own thumbs on Numbers and Symbols, Symbols' left
thumb reaching Numbers too. The keymap draws 26 combos, and the layout types with ten of them:
`;` (RBM and RBR together, on Alpha 1 and Numbers), `à` (RHM and RHR, on Alpha 2), the dead keys
`´` `` ` `` `^` `~` `¨` on Alpha 2, `€` on Symbols (RTR, RTM and RTI together) and, on Numbers, `°`
(RBR, RBM and RBI) and `º`, or `ª` when held (RHR, RHM and RHI). A dead key types the letters no key
types, `ñ` `ü` `è` and the rest, and leaves `á` `é` `ã` to the Alpha 2 keys that have them. The other
16 are commands there, on the keyboard and never pressed by the analysis: on Alpha 2, `-` `?` `!`
`:`, which Symbols already has as keys; on Numbers, `g`, `j`, `k` and `|`; and on Alpha 1, the letters
the keymap puts on chords, `k` `x` `q` `w` `z` `y` `v` `j`, each two neighbouring keys, which Alpha 2
types; tick **Typing** on a combo, in **Combos**, to let it type. The keymap draws no `¿` or `¡`, so
Magic Romak has neither, and Spanish lists them as punctuation it lacks. It also cannot type `£` `§`
`«` `»` `ı` `ß` `œ` `æ`, which the keymap has no way to, so French lacks `œ` and German `ß`.

### Which layer wins

When two layers are on at once, a key comes from the one later in the list, further right in the
**Layers** tab. A key that is
transparent on that layer falls through to the next one up, and every key falls back to the base
layer in the end, which is why it stays first.

## Combos, typing paths and the rest

The other tabs hold what is not on a single key. Every tab but **Board** shows what it holds as
cards in one strip, as tall as a combo's card on every tab (on a phone, **Combos** and **Special
Behaviors** have a shorter one: see [On a phone](#on-a-phone)). The strip scrolls sideways inside its
panel, with its scroll bar, by swiping, or with the mouse wheel while the pointer is over it, which
keeps the page where it is, at either end too:

- **Combos** are keys pressed together. The top of the tab is a strip of small boards, one for each
  combo, with its keys marked and what it types on a key under them. A combo picked as a box on
  the board, even the one already open, scrolls into view in the strip and takes focus there.
  A combo picked in the strip turns the board to the first layer the combo works on, with its keys
  and its box outlined there.
  The last card is **New combo**: tap it, tap the keys on the board, then **Add combo on** the layer
  shown. A combo added opens in the **combo editor**, in the key editor's place, with
  nothing to do yet; so does a combo picked in the strip, a combo's box on the board, or one picked
  from the button beside **Heat**. **✕** on a card removes the combo. A combo can be any kind of key
  but Transparent, from the same tiles a key has: a tap-hold, an adaptive key, a macro, a tap dance,
  a morph, a layer and the rest. **From this layout** and **Or type** work as they do for a key.
  Under them are its keys (**Pick again on the board**, tap the new keys, then **Use these keys**),
  the layers it works on, whether it is used for typing, and its timeout, how long its keys have to
  go down together. The analysis presses it as it would a key: it types, adapts to the key before
  it, accents the next letter, turns a layer on, or, held, does what its hold does; a tap dance on a
  combo types its second part when its keys are pressed together twice. **Typing**, ticked by
  default, makes the combo an eligible way to type what it makes, alongside the other ways.
  A directly available single key costs fewer physical presses than a combo. Typing paths can
  explicitly prefer the combo. A dead key on a combo makes no letter: like any dead key, it types only the letters
  nothing else types whole. Unticked, it is
  a command: on the keyboard, never pressed by the analysis, with *not typed* on its card, and not
  drawn on the board. The board draws it on the gap between its keys, its hold
  small under what it types; one on three or more keys, on keys apart, or with no room on its gap,
  is under the button beside **Heat**. Each change is one edit that Undo takes back. A change is
  refused, with its reason, when it would leave fewer than two keys, a key or layer the layout does
  not have, or the same keys as another combo on one of its layers.
- **Special Behaviors** lists the layout's adaptive keys, alt repeats, macros and mod morphs, and
  its sentence spaces, a card each, kind by kind, on a key that shows what it types. Each names its
  layer and key, or its combo. An adaptive key, an alt repeat too, is one card: the macros it types
  after a letter are in the key's editor. A macro's card opens it with its steps in the key's
  editor, where each step is edited as a key is ([Macros](special-keys.md#macros)). The board is under the
  cards, as on **Combos**: pick one and the board turns to its layer with the key selected, or
  opens its combo in the editor, and the card is marked. A key or combo picked
  on the board scrolls its card into view in the strip. A shift key that starts caps word is one of
  the mod morphs. Adaptive keys, alt repeats and sentence spaces need a ZMK module, linked in the
  key editor. Caps word and the sentence space are keys, made with their tiles like any other, on
  any key, and not switches.
- **Typing paths** list the other ways a character can be typed, a card for each, with the character
  on a key at its left. Left alone, a character is typed
  the cheapest way from where the typist is: the fewest presses, then the one that leaves no layer
  key held, then the one that makes the fewest same-finger pairs with the keys before it in the
  word, then the less effort. Every physical key of a combo counts when comparing presses, though
  the combo remains one event in the metrics. A combo still wins over a key that cannot be pressed
  just then, one held down or on a thumb of the hand whose other thumb holds one. A dead key's way
  comes last, used only where no key, macro or combo types the accented letter whole.
  Drag or use the arrows to put one way first instead, and that order is kept. Two cards come before them, in the same shape, for rules that hold for the whole layout,
  each with its ways in a list: **Shift kind**, how a capital is typed, with the shift key tapped
  once before the letter (**Sticky (one-shot)**) or held while the letter goes down (**Hold**), and
  **Doubled letters**, how a letter typed twice in a row is typed, with the **Repeat key** or by
  **Tap twice**, tapping its key again. Both ways of each are on. The one marked is the one the
  analysis uses: the first that is on and that some key of the layout gives; a way no key gives says
  so and is passed over. Left alone, a capital takes the cheapest key that gives Shift, held or
  tapped, and a doubled letter the cheaper of the repeat key and tapping twice, tapping the same key
  again counting as three presses and a Repeat on a layer counting the press that reaches it; so
  **Shift kind**, where keys both tap and
  hold Shift, and **Doubled letters** mark no way until you set them. Once you move or turn off a
  way, the order you set is the rule: a capital takes the cheapest key of the first way in that
  order that some key gives, and a doubled letter the first way that works. A Repeat on a layer is
  two presses, the layer key and Repeat: left alone it is used for a doubled letter even though
  tapping the letter again is one press, since one finger tapping a key twice counts as three and
  two taps on two fingers are better. That is the same key pressed twice in a row: a Shift or a
  layer key between the two taps is no repeated tap, and the Repeat key is not pressed twice in a
  row, so a third letter of three is tapped again. Where the Repeat takes three presses the layer
  keys left held and then the effort decide. With **Repeat key** first it is used for every
  doubled letter. Either way a Repeat is used only where its layer is reached directly: by a key
  on a layer that is already on, a hold, a one-shot or a toggle. A Repeat behind a third layer, or
  on a layer that comes on only as two others are held together, is no way to type, and the
  letter is tapped again. Where the layout has no Repeat key, or doubled letters are set to tap
  twice, nothing changes. A character with a path of its own keeps it for its doubled letter. One way always stays on: the last that some key
  gives.
- **Configuration** has the board itself, in cards: the **preset** and the **keys** of the board,
  and then two cards for how the layout's one-shots end, **One-shot layers** and **One-shot keys**:
  as the next key goes down or not, whether they stay on while a modifier is pressed, and after how
  many milliseconds unused.
  Pick another **preset**, or tap a key of the
  board to take it away and a **+** to add one, where a preset of the same kind has a key the board lacks. A key
  can go only if it is Transparent or None on every layer and nothing else uses it: not a combo,
  or the space or shift key. A key in use is grayed, and says why when you tap or point
  at it. Keys keep their names, not their places: a preset of another kind, such as a row-stagger
  board, may put a kept key under another finger. A preset that would lose a key in use is refused,
  with the key named. A key the board gains starts empty. Which keys are space and shift is not
  set: the space key is a key that types a space on the base layer, a thumb if there is one, and
  the shift key one that taps or holds Shift there. A layout keeps the ones it was made with while
  they still do that, and takes others when they stop; with no key that shifts, it has no shift
  key, and **Shift kind** under **Typing paths** says no key does.
- **Export** shows the whole layout as LayerBench JSON or as a keymap-drawer file, in a text card
  that scrolls inside itself, beside the card with its buttons (on a phone, to the right of it:
  swipe the strip, and the buttons' card says so): the format, and under it two buttons
  that keep their places in either, **Refresh from editor** and **Load into editor** for the JSON,
  **Download .yaml** and **Copy** for the YAML.

## On a phone

Everything works by tapping. The page is one column: the tabs, with **Key** and **A word, typed** side
by side on **Board**, then the board and the **Summary**, in one card. **Combos** and **Special
Behaviors** draw the board too, and the other tabs the **Summary** alone. Tap a number of the
**Summary** for [its details](analyzing.md#every-other-number), in a popup.

Selecting a key opens its editor right under the board, above the **Summary**, and the page scrolls
down to it. **Key Numbers**, at the right of the **Summary**
heading, opens [the key's numbers](analyzing.md#a-keys-numbers) in a popup; a pair or trigram tapped
there closes it and is outlined on the board. A tablet held upright has the same page. The board
scrolls away with the page as you work through the editor, leaving it the screen; scroll back up for
the next key. A move brings the board back by itself, with nothing left selected. Tiles and chips are
sized for a finger.

To drag a key, rest your finger on it for a moment first. A [missing key](#missing-keys) is
dragged straight away, or tapped and then the key tapped.
**Swap with…**, **Copy to…** and **Send to layer…** do the same without dragging. Resting a finger
on a key and lifting it without moving adds it to the keys selected, to [move or clear several at
once](#several-keys-at-once). The on-screen keyboard stays down until you tap a text field, such
as **Or type**.

The page opens with the whole board and its layer navigator in sight, on a phone of 360×640 and
larger, on **Board**, **Combos** and **Special Behaviors** alike. To make room, the bar at the top
holds the name beside **Save**, **Copy** (**Save as copy**) and the gear (**Settings**), and marks
unsaved edits with a dot rather than the word *unsaved*; a custom layout and a variant, and any
layout on a phone narrower than 360px, have those buttons on a line of their own under the name.
**New variant**, **Compare** and **Share** are the **＋**, the arrows and the joined dots beside
the picker. **Key** says in a line how to pick and swap a key, and its **?** leads to [Moving keys
around](#moving-keys-around); a word typed in **A word, typed** takes the whole row. The strips of
**Combos** and **Special Behaviors** are short, a combo's card leaving its small board to the board
below.

A quick swipe up or down scrolls the page, and a quick swipe sideways on the board turns it to the
next or the previous layer. A board wider than the screen pans under your finger first; swipe from
its edge to turn the layer.

## Keyboard shortcuts

With the board focused, the arrow keys move between keys; the board is one stop for `Tab`, not
one for each key.

| Key | Does |
|---|---|
| any character | starts the key's binding with it, in **Or type** |
| `Enter` · `F2` | puts the whole binding in **Or type**, ready to replace |
| `Space` | selects the key; with `Shift`, adds it to the keys selected, or takes it out |
| `Delete` · `Backspace` | makes the key do nothing, or every key selected |
| `←` · `→` | on the layer navigator, goes to the previous or the next layer; on the panels' tabs, to the previous or the next panel |
| `F2` | on the layer's name in the navigator, renames the layer |
| `Alt`+`S` | starts a swap; then `Enter` or a click on the other key |
| `Enter` · `Space` | with a [missing key](#missing-keys) tapped, puts it on the key |
| `Escape` | cancels a swap, a missing key tapped or a combo pick; then clears an outlined pair; then closes the editor |
| `Ctrl`/`Cmd`+`Z` | undoes; with `Shift` as well, redoes |
