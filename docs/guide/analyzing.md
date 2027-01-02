# Analyzing a layout

**Analyze** types a sample of text on the layout, key by key, and shows what that took: a heat map
of the keys, the numbers under it, and how any word you give it is typed.

Each group of the page, **Board**, **A word, typed**, **Summary** and, but on a phone, **Numbers**,
folds away under its heading, and so do **Layouts**, **Metric comparison** and, under each layout's board, **Summary**
in **Compare**, where folding one layout's folds the other's, as the two are read against each
other. This browser remembers which you folded and which you opened. The **Legend**, the list of
what the numbers in the corners of the keys stand for, does not take room on the page, folded or
not: it is a button at the right of the **Board** heading in **Analyze**, and of the **Layouts**
heading in **Compare**, and opens a popup. In **Compare** the popup lists both layouts' keys, each
under its layout and the layer its board shows, so one is read against the other. It lists the keys
of the layer the board is showing when you open it; **Close**, **Escape** or a tap beside it closes
it. In **Analyze**, the editor tabs, key hint and **A word, typed** are above the board.
On a desktop, the board takes the page's width, with the **Summary** under it, which holds **Undo**,
**Redo** and the last change too. Select a key or a combo and its editor opens on the right, from the
top of the board down. The board makes room for it, and under the board, as wide as it, come the
selected key's **Key Numbers** and then the **Summary**, which stay where they are however long the
editor gets. On a phone the editor
and Summary remain in the board's card and selecting a key brings its editor into view.
In **Compare**, the Summary is in each layout's card.

Two numbers lead: **Effort**, how far the fingers move to type the text, and **SFB**, how often
one finger presses two keys in a row. Lower is better for both. Both, and some other numbers, also
carry a [badge](#what-the-badges-mean) that says how good the number is, in the same five words for
every one: *Great*, *Good*, *Fair*, *Weak* and *Poor*.

## Effort and SFB

These are the two numbers every layout is shown and ranked by.

**Effort** is how far your fingers move to type 100 characters, in key widths. It counts:

- **the way to each key**, from where the finger is: from its last key when it pressed that one just
  before, and from nearer its home key the more presses have passed since;
- **every press**, as a key's depth: letters, spaces, layer keys tapped or held, and thumbs, so a
  layer is never free;
- **every key of a combo**, as each of its fingers moves: two keys pressed together cost what the two
  cost;
- **scissors and lateral stretches**, by how far apart they pull two fingers of a hand.

Moving a slow finger counts for more: the same move costs a pinky more than three times what it
costs an index finger. A same finger pair costs the way between its keys, with no penalty on top.

Effort is a distance, not a measure of comfort. It has no opinion on alternation, rolls or
redirects, which have numbers of their own, and it knows no layout and no letter. The distances,
scissors and stretches are the Keyboard Layouts Doc's, and the finger speeds Genkey's; the Doc has no
such total, and putting them together is LayerBench's ([its sources and
checks](../research/finger-work.md)).

The **cyanophage-like** rules have [cyanophage's](https://cyanophage.github.io/playground.html)
Effort. Each key position has a cost, from 0 under the index, middle and ring fingers on the
home row to 8 in the inner bottom corners, and Effort is the average cost of a keystroke, multiplied
by 577 as his playground does. Ten layouts whose thumb types nothing but space read there what his
playground prints, to his two decimals, when both are given the text as LayerBench types it ([the
cyanophage check](../research/cyanophage-e2e.md)); a text pasted into his page as it is reads a
little differently, as the two read text differently. A layout with a letter, a Repeat key or a
layer on a thumb differs a little more: a thumb press costs 1 here, where he charges nothing. A
space counts as a keystroke that costs nothing.

The two Efforts are different units, so never compare one with the other. Two of the same kind
compare directly only when they were counted the same way: on the same text and sample, under the
same rule set, with the same **Shift** and typing settings, as every layout in the Library is.
The [glossary](../METRICS.md#effort) says more, and
[where the methods differ](../METRICS.md#where-the-methods-differ) how it compares with other tools.

**SFB**, same finger bigrams, counts the consecutive key pairs that one finger presses on two
different keys, as a share of the letters typed (the cyanophage-like rules divide by keystrokes
instead). It is the first measure of the
[Keyboard Layouts Doc](https://docs.google.com/document/d/1W0jhfqJI2ueJ2FNseR4YAFpNfsUM-_FlREHbpNGmC2o),
§4.1. Pressing the same physical key twice is a repeat, not an SFB, including a single key next to a
combo containing it. A different key on the same finger still counts as SFB; the distance is measured
from the shared finger's physical combo member.

### Sorting and comparing

**Library**, where the site opens, shows Effort and SFB on every scored card. Under **Sort by**,
choose **More** to rank layouts by any other metric in the current rule set. Its value appears
beside Effort and SFB until you choose **Effort**, **SFB**, **Name** or **Home row**. For example,
**Home row usage** puts the highest percentages first. **Home row** sorts by letters instead.
Ties go by name, and layouts without a value come last.

All layouts are scored on the same sample of the same text. Sorted by Effort, the order is that of one model of the work the fingers do (see [Effort and
SFB](#effort-and-sfb)), and holds for that text and those rules: choose another rule set, here or in
**Rules**, and the list is ranked again by it. By home
row, layouts go in the alphabetical order of the letters their base layer types on the home row,
left to right: Qwerty as `asdfghjkl`, a home row mod as the letter it taps, and a key that
types no letter left out. **Rank and filter**, the gear (⚙︎) beside **Sort by**, holds **Name**,
which lists only the layouts with what you type anywhere in their name, or in a variant's, whatever
its capitals and accents, and stays until you clear it or reload the page. It also holds
what the ranking is made with, and **Boards**, which lists only the layouts on the boards you tick, so you can keep to the keyboards you own; the layouts on the others are not scored at
all. Your custom layouts, the ones you keep, are marked *custom* and ranked in the same list as
the bundled layouts, the ones that come with the app; untick **Custom layouts**, in **Rank and
filter**, to leave them out, or **Bundled layouts** to leave out the bundled ones. A layout with
[variants](saving.md#variants) has one card and one place: its card says how many it has, and you
choose there which is ranked. Community
layouts, ones other people made and
the Library accepted, are ranked there too, marked *community*, each in the category its keys give
it; untick **Community layouts** to leave them out. They are read from GitHub each time the Library
opens, with no sign-in, and kept in this browser, so the ones read last are listed at once, and
still there offline. A link names one as `community:` and its id, and opens it in **Analyze** or
**Compare** for anyone. Bundled, custom and community layouts each have a switch of their own, so
to list only your own, untick **Bundled layouts** and **Community layouts**. When the name, those
switches, the categories, the languages or the boards leave some layouts out, a line under **Sort by** says
how many are listed and why; when they leave no layout in the list, the list says so instead of
standing empty. Each layout takes its
place as its score arrives. This browser remembers the scores, the sort and what you chose to list, so the next
visit opens already ranked; the scores are checked again quietly, and a layout moves only if its
numbers changed. **Compare** puts every number for two layouts side by side, with the difference and which
of the two does better. Each layout's board has its own layer navigator, to look through every layer of
both. At the right of it, the **Combos** button shows the
[combos the board does not draw](#combos).

Both of Compare's boards are coloured by [heat](#heat). **Heat**, above them, chooses what the colour
measures, the same five choices as in Analyze, and the link keeps it, so **Analyze A** and **Analyze
B** open on it too. One scale colours both: the busiest key of either layout, on any of its layers,
is the hottest colour, so the same colour is the same amount on both and the two boards are read
against each other. A line under **Heat** says what the colours mean, a key's tooltip gives its
percentage of that busiest key, and the share of the typing on the layer shown is beside each
navigator. The colours wait until both layouts are scored, as the scale is of the two, and again
while either is scored anew, after another layout or other settings are picked.
A layout that could not be scored stays plain, and says so, while the other is coloured on its own.

**Swap**, beside **Export** above the boards, shows Layout B before Layout A, and pressed again puts
them back. On a phone, where the two are one under the other, it is under **Export**, and a quick swipe
to the left or the right over either layout does the same, so the two can be looked at in turn in one
place. A layout with more than one layer keeps the swipe on its board for turning them, and a board
wider than the screen pans first. Only the order changes: A and B stay with their layouts, and so do
the pickers and the numbers. A link and an exported image have A first either way, and the page opens
with A first.

**Heatmaps**, the button beside **Sort by**, colours the keys of every card's board by [heat](#heat),
as Analyze does. It is off until you press it, and this browser remembers whether it is on. While
it is, **Heat** beside it chooses what the colour measures, the same five choices as in Analyze, and a
line under the scores says what the colours mean. A card's colours come from this visit's analysis of
the layout, the one that checks its numbers, so they are what **Analyze** shows for that layout on the
same text and rules. They appear card by card as each layout is scored, so after a reload the scores
are there at once, from the last visit, and the colours follow. A card shows the heat of the layer
its navigator is on, coloured against the busiest key of all the layout's layers, as in Analyze, so
turning through the layers compares them; a key's tooltip gives its percentage of that key. A layer
with nothing to show for the measure stays plain, and says so under the board.

Each card also names the layout's [category](#categories), a link to how it is worked out, so you
can keep the list to the ones you want: untick a category under **Categories**, in **Rank and
filter**, to leave its layouts out of the list and the ranking. The order is the sort's alone,
whatever the category.

Layouts are compared on the text, not on their presses. The pair rules are a share of the letter
pairs the text has, SFB of the letters it has, and Effort is per character typed, so a layout's layer taps, holds
and one-shots, which can never be a same-finger letter pair, do not make it look better than it
types: each adds its cost to Effort but no keystroke. A layout typing each character with one press
gets the same numbers either way. Alternation, rolls, one-hand rolls and redirects are shares of
the trigrams the fingers type: a trigram with a thumb press in it, a letter, a tap or the space bar,
is none of them, and is not in what they are a share of either, so a tap between two letters does
not pass for a good trigram nor thin out the bad ones, and a letter on a thumb does not count as a
bad one. Hand balance, pinky off, home row and inner column count the finger keys alone.

**Total Hand Balance** shows each hand’s share of all simulated presses. It includes thumb letters,
layer keys and Repeat, plus spaces when **Space** is on. Each combo counts once, split equally
between the hands if both take part. The summary shows the gap in percentage points as **Total Δ**. On Piano, typing
`ev` takes one letter on each hand and a right thumb tap between them. Hand balance reads 50/50,
while Total Hand Balance reads 33.3% left and 66.7% right (*heavy*).

The busier hand’s share determines the Total Hand Balance rating. Up to 55% is *even*, above
55% through 60% is *leans*, and above 60% is *heavy*: Great, Fair and Poor on the badge. Both presets use the same cutoffs across
languages and Space settings. The [measurements](../research/hand-balance-bands.md#total-hand-balance)
show how the ratings vary across layouts.

A layout that has no key for letters the text's language needs skips them, and skipping is free, so
its numbers flatter it. They are shown, and [not rated](#when-a-layout-is-not-rated) where one of the
letters is of `a` to `z`. Each card says
what share of the text it skips, and which letters, but the
list stays in one order, by the sort alone: neither a layout that skips them nor its type or category
is set apart, so on a Portuguese text, say, a layout without `ã` or `ç` sits where its Effort or SFB
puts it, with its note. A layout that comes with the app types what its author's design types, so on
a Portuguese text most of them lack letters and say so on their cards; Romak, Magic Romak, the three
Hands Down and T-34 type them, and a layout of your own can start with an
[Accents](editing.md#default-layers) layer. A layout is also held to the languages it is for, chosen in **Settings** in **Analyze**: one
for Spanish that has no `ñ` says so on its card, whatever the text, though on an English text it
skipped nothing for Spanish. A layout that comes with the app is for the languages its author
states: English and Portuguese for Romak and Magic Romak, and English for the rest, including
those whose author names no language, Qwerty among them.

**Measure languages**, beside them in **Settings**, adds the languages a layout performs well in.
A layout performs well in a language when it types every letter the language needs and its Effort
on the language's news text is in the better half of the bundled layouts': fewer than half of them
beat it. The text is the one the Library ranks on, the language's Leipzig news corpus on the
[Layouts Doc rules](#the-layouts-doc-rule-set), letters only, 100,000 symbols. The button analyzes
the layout in hand once for each language it types and is not for yet, and counts the Efforts
stored with the app for the bundled layouts that are lower than its own. It says which languages it
added, and why not the others: the letters it lacks, or the Effort and how many bundled layouts beat
it. The languages are added as one edit, which **Undo** takes back, to a layout of your own and to a
copy of a bundled one alike. It never takes a language away.

**Languages**, in **Rank and filter**, lists only the layouts for the languages you tick: a layout
stays listed while one of the languages it is for is ticked, so Magic Romak, for English and
Portuguese, is listed with Portuguese alone. It goes by the languages a layout is for, not by those
it can type. Each box says how many layouts are for its language, a layout for two counted in both.
In the Library, its filter, counts and cards, a layout that names no language is for English, and
so, for the filter, is one that names only languages the app has no text for; such a language gets
no chip on the card. A layout made with **New layout**, or imported from text or from a
keymap-drawer file, starts as one for English; one pasted as JSON keeps the languages it names.
Every layout that comes with the app names at least one. All are ticked at first; **All** ticks them all and **None** clears them, and
unticking **None** ticks them all again. With none ticked the Library lists nothing and says so. The
choice is kept in this browser, not in the link, as the categories and boards are.

**Rank with** switches special features off for the ranking: adaptive keys (they type their default
letter), the repeat key (doubled letters are tapped twice), typing combos, and macros that type two
letters or more, such as `qu` or `ão`. A macro typing one letter, like Magic Romak's accents, is how
the layout reaches that letter, and stays. What a feature typed is typed another way, or skipped if
there is none. **Analyze** on a card opens the layout, ranked the same way, and says so.

The same switches are in every view that analyzes, in its **Settings**. **Compare with**, in
**Compare**, types both layouts without the features left unticked and draws their combos that way;
their keys are drawn as written, as in **Analyze**. **Analyze A** and **Analyze B** open either one
typed the same way. **Analyze with**, in **Analyze**, does it for the
one layout, which is still edited as written: only its numbers leave the features out.

### Categories

A layout is in exactly one category, which follows from its own keys, whether it came with the app
or is yours. The name on each card in the Library leads here. Three rules decide it, checked in
this order, and the first that fits is the category:

1. **Special**: a layout with an adaptive key, a macro, an alt repeat or a mod morph, on a key or on
   a combo, or with more than one alpha layer. A sentence space, which changes with the key
   before it as an adaptive key does, makes a layout Special too. So does a shift key that starts
   caps word, which is a mod morph. A mod morph that only changes one plain character to another
   with Shift alone does not make a layout Special; it remains listed in **Special Behaviors**.
2. **Thumb Alpha**: a layout that is not Special, but where a thumb key types a letter on an alpha
   layer.
3. **Standard**: a layout that is neither: no special feature except a Shift-pair Morph, no letter
   on a thumb, at most one alpha layer.

Key count plays no part in the category. QWERTY is Standard on both ANSI and ISO.

An *alpha layer* is a layer where a key types a letter from a to z by itself: as a plain key, as the
tap or the hold of a tap-hold, as a layer-tap's tap, on either side of a morph, in a tap dance, or
as an adaptive key's default or one of its branches. The letters a macro types do not count. A
layout that has an Accents layer has the [default layers](editing.md#default-layers), Numbers,
Symbols and Accents, and nothing on them counts toward its category, nor does a combo that fires
only on them. One without Accents has the layers its author defines, Numbers and Symbols among them,
and they count.

### Changing the costs

What Effort costs is in its rule's `params`, changed in a rule set's **JSON** in **Rules**: **Export
current**, edit them, then **Import (replace current)** and save the set. The change applies wherever
that rule set is used.

- Under the Layouts Doc rules, `finger_speed` is how fast each finger is, `press_depth` what a press
  costs, and `spreads` the scissors and stretches it counts, with their weights. **Hard words** has
  its own copy.
- Under the cyanophage-like rules, `effort` is the cost of each key. A thumb is a key like the others
  there: give it a cost by its key, `L0` or `R1`, and that replaces the 1 every thumb press costs.

## How a text is typed

LayerBench does not look letters up in a table. It works out the physical presses that produce
each character on this keymap (the layer key first, the shift, the combo, the adaptive key) and
measures those presses. A letter on a layer costs its layer key too, and a one-shot that is used up
by the wrong key counts as wasted.

When a character can be typed more than one way, it takes the fewest physical keys pressed (each
key of a combo counts, so a key of its own beats a combo that types the same, though the combo is one press in the measures; but
not where that key can't be pressed because a held thumb is in the way, or where reaching it would leave a layer on or a layer key held
that the combo does not), then the way that leaves no layer key held, then the one that makes the fewest same-finger pairs with the keys before
it in the word, then the one with less effort on cyanophage's grid, where a thumb is free, so what
is typed never depends on what a thumb costs. Where the layout has a Repeat key, a letter typed
again by tapping the same key again counts as three presses: one finger tapping a key twice is worse
than two taps on two fingers, so the Repeat key is used for a doubled letter even where it takes two
presses, a layer key and Repeat, as long as its layer is one key away: a Repeat behind a third layer
is not used. Without one, or with doubled letters set to tap twice, nothing changes. When several keys reach a layer the same way, each
word is typed with the one that makes it the fewest same-finger pairs, so the key tapped for a
layer can change from word to word, as **How is this typed?** shows.

A macro or any key that types several characters at once is pressed wherever the text has them all,
before typing them one at a time is tried. One that types a mark and then a space, such as `, ` or
`. `, types the word's space with its mark, when that presses no more physical keys than the mark
and then the space bar, each key of a combo counted: it is one press, the word's last, counted as the mark's key would be, with **Space**
on or off, and named with the space as the board draws it: `,␣`. Its space ends the word, so the
next letter starts one, and the words are counted as with the space bar; with **Space** on it pairs
with the next word's first letter too, as the space bar does. Where no space follows the mark, the
key's other ways type it, such as a hold that types the mark alone. A macro is matched only where its
space is the last thing it types, after marks alone: one that types a word and its space, `and `,
is not pressed, and the word is typed letter by letter.

Type a word into **How is this typed?** and the board plays it: each press lights up in turn, on
the layer it lands on, and a thumb held for a layer stays marked while it is held. The ring on a
layer's reach keys, the keys held or tapped to get to it, stays all along. The presses are
listed under the field; tap one to stop on it, and **Play** to start again. Characters the layout
cannot type at all wait in the [missing-keys tray](editing.md#missing-keys) under the board, with
how often the text has them. Each one breaks the word it is in, so the more of the text's
characters wait there, the more the numbers understate the cost.

### Heat

**Heat** colours each key by its part of the work: how often it is pressed (**Usage**), its part of
the same-finger pairs (**SFB contribution**), of **Effort** or of **Finger travel**, or how often it
is tapped to reach a layer (**Layer taps**). A key's part is the same number [its own
numbers](#a-keys-numbers) give: a pair counts half on each of its keys, Effort is the
work of pressing it, its half of any scissor or stretch included (under the cyanophage-like rules its
cost times its presses, so the free home-row keys and the space bar stay cold), and travel counts on the key a
finger moved to. Each layer counts only what was pressed on it, on the key that typed it. The thumb
tapped for Alpha 2 is warm on the layer it is tapped on, not on Alpha 2. A key that lets the layer
below show through is warm on that layer, where the key that types is drawn. A rule set without the
rule a choice is made of draws **Usage** instead, in the Library and Compare as here.

Whatever the heat measures, a key's tooltip on Analyze's board also gives its share of the
presses, `12.34% of presses`, and a screen reader reads it with the key's name. It is the share
[its numbers](#a-keys-numbers) open with, written the same way: the key's presses on the layer
shown out of all the presses counted, on every layer, with two decimals, `under 0.01%` for a key
pressed rarely and `0%` for one the text never presses. A layer's keys add up to that layer's
share and the keys of every layer to 100%, less the presses of combos, which are the combo's and
not any one key's: a key pressed only in combos reads `0%`, and its numbers count them apart. The
tooltip gives this share alone: what the heat measures is the colour's, and each part of it is in
the key's numbers.

A press counts on the layer whose key was pressed, so a key that holds or taps for a layer is
counted on the layer it is pressed on; on the layer it leads to it is usually transparent, and a
transparent key, like one with nothing on it, says nothing. By default the space key is not counted
([Case and space](#case-and-space)), so a key that types a space says `space not counted (Space is
off)` in place of a share, and has one like any other key once **Space** keeps it in. While the
layout or the settings are no longer those the numbers were made on, until the new analysis lands,
each share says `(updating)`, as the key's numbers do. A touch screen has no tooltip: tap the key,
and its numbers say the same share. The Library's cards and Compare's boards give the percentage of
the busiest key instead, as above.

One scale colours every layer: the busiest key of all of them is the hottest colour, and every other
key, on whichever layer, is coloured by its share of that. A key with the same share has the same
colour on every layer, so the layers can be compared at a glance: a layer of rarely pressed keys, such
as Numbers or Accents, stays pale beside the base layer, where scaled on its own it would have looked
as busy. The Library's cards have heat too, under [Heatmaps](#sorting-and-comparing), where a key's
tooltip gives the percentage the colour stands for, and so do Compare's two boards, on [one scale for
both](#sorting-and-comparing).

With heat on, the percentage at the left of the layer's name, **of presses**, is the share of the
typing done on that layer: the key presses made on its keys, out of all the key presses counted, the
space key's left out unless **Space** keeps it in ([Case and space](#case-and-space)). It is the
same in every heat mode, and the layers' shares add up to 100%, give or take the rounding to a tenth.
A layer the text never reaches reads 0%, and one it reaches too rarely to show a tenth reads
**under 0.1%**; by default **Counts** counts letters only, so a layer of digits or symbols reads
little or nothing there. It is on every board that draws heat: Analyze's, the Library's cards under
Heatmaps, and Compare's. While Analyze is **updating…** after an edit, the numbers on show
are those of the layout before it, so no share is written until the new ones land.

### Combos

Combos marked for typing are drawn on the layers where they work, as
[Keymap Drawer](https://github.com/caksoylar/keymap-drawer) draws them. One on two keys side by
side, one above the other, or diagonal, is a small box on the gap between them. It shows what it
types, and what it does held under that.

Combos on three or more keys, or on keys apart, are not drawn on the board; nor is one whose box
has no room on its gap. The **Combos** button, at the right of the layer navigator, opens them for
the layer shown. Each is drawn once, on a small board of its own with its keys filled, as Keymap Drawer
draws a combo apart. Under it are the layers it works on. Pick one to open it in the combo editor.

The boards of the Library's cards, of **Compare** and of the import preview are drawn as Analyze
draws its board, with the same **Combos** button. Compare's have heat, the Library's have it once
[**Heatmaps**](#sorting-and-comparing) turns it on, and the import preview's has none. Nothing on
them is edited: the button only shows the combos. A Library card does not list what its numbered
keys do; open the layout in **Analyze** for that.

In **Analyze**, a box lights up with its keys when a word uses it; for a combo off the board, the
button lights up. Pointing at a box, or focusing it, outlines its keys. **Combos**, under *On the
board* in **Settings**, hides them, and the button; a combo being played still lights its box, if
it has one.

### Case and space

By default capitals count as lower case and the space key is left out of the counts, as the
Keyboard Layouts Doc does. **Shift** types capitals with Shift instead, each through the cheapest
key that gives it, the shift key, a one-shot or a held Shift, a home row mod among them, the Shift
press weighed as part of the word; where the layout has no key that gives Shift, no capital at all.
With **Shift** off, capitals in the text become lowercase. Shift and other modifiers are still
pressed and counted when needed to type a distinct symbol (such as `!` or `@`), a lowercase letter,
or a shifted dead-key accent. An uppercase-only output cannot type a lowercase letter.
A layout written in symbols with a Shift key is also assumed to have the US Shift pairs for
marks and digits, such as `'` and `"` or `1` and `!`, for the characters it does not type
itself. A key, layer, macro or combo that types the character comes first, wherever it works:
the pair is typed only where none of the layout's own ways can type it, as after a letter that
changes an adaptive key, or behind a one-way layer. Turning those ways off in a typing path
does not bring the pair back. A key's own Shifted symbol or Shift Morph wins on that key, and a
Morph naming only one Shift leaves the other with the pair. The assumed characters type
themselves, not as dead keys. Layouts written in keycodes follow their chosen host instead.
**Space** keeps the space key in. Both are among the feature switches, in **Settings**. **Counts**
says what of the text is counted: letters only, the default, or numbers and symbols as well. The
symbols are those a symbol layer carries and those the bundled texts use. Curly quotes, German's
`„ ‚` among them, dashes and the ellipsis count as their plain forms, and a language's own
punctuation, Spanish `¿ ¡` say, is kept in any count.

With **Space** on, a layout whose Repeat key and space bar are on one thumb lists a pair named
`⟳␣` among its SFB: a doubled letter typed by the Repeat key, then the space, is one thumb on two
keys, and the thumbs count. A press of the Repeat key is named `⟳`, as the board draws it, not by
the letter it repeated; an adaptive key's other branches, Magic Romak's `h` after `a`, keep the
letter they typed. Point at the row to see the keys in its tooltip: *L1 (Repeat) → L0 (space /
Numb) · same finger, LT*. A key's numbers name them the same way when a row is pointed at.

### The text itself

**Corpus** lists the texts that come with the app, each with where it came from, and opens on the
text in force, or on English. Six are news, in English, Portuguese, Spanish, French, Italian and
German. Three are what news hardly has: **Code — C family**, lines of C, C++, C#, Java, JavaScript
and TypeScript, Go, Rust, PHP, Kotlin and Swift, **Code — Python family**, lines of Python, with a
few in Nim and GDScript, and **Markdown — AI agents**, English as it is typed to work with an AI
agent: instructions, rules, prompts and docs. Every list of texts is in the same order: the English
texts first, then the rest by name.

These three are made of symbols, so set **Counts** to *Letters, numbers and symbols* to read them
as they are typed: with letters only, they are read as identifiers and words alone. The code is
what open-source projects wrote, under their own licences, with its comments taken out, where the
names and addresses of a project are; a line break and the indentation after it count as one
space, since the analysis does not press Enter or Tab. Which projects, and what was left out, is in
[CODE-SOURCES.md](../../packages/corpora/raw/CODE-SOURCES.md), and
[the research note](../research/code-corpora.md) says how the texts were chosen.

Your own text can be pasted or uploaded there and analyzed like any other, and **Save to library**
keeps it and opens it:
custom texts are listed in **Corpus** and offered in every view that analyzes, under **Custom**,
after the ones that come with the app. A text published under an open licence can join the ones
that come with the app, by pull request on GitHub; the
[README](../../README.md#bundled-corpora) lists the steps. **Sample**, on **Analyze**
and **Compare**, sets how much of the text is typed, 100,000 symbols unless you choose more: more
gives steadier numbers, less gives them sooner, which matters most while a layout is being edited,
since every edit types it again. **Library** ranks on at most 100,000 symbols, since it types the
text once for every layout, and says so above the list; a layout opened from it keeps that sample in
**Analyze**, so its numbers there are the ones its card showed. **Mix with** blends a second text
into the first, in the share you choose: **Analyze** analyzes on the mix, **Compare** compares on it
and **Library** ranks on it.

A layout's languages are chips: on its card in **Library**, in the **Summary** above its numbers in
**Analyze**, and above each layout's numbers in **Compare**. Tap or click one and the whole page is
on that language's news text, the one that comes with the app, alone, any text mixed in taken off:
**Library** ranks every layout on it, **Analyze** analyzes on it and **Compare** compares both on
it. The chip of the text on show is in bold and underlined. **Analyze** shows the languages as the
layout's list has them; **Library** and **Compare** read a layout that names none as one for
English. In **Library** the card whose chip you pressed stays where it is on the screen while the
list is ranked again around it, as the scores for the new text come in, until you scroll or press
something else. On a wide screen, where the cards are in columns, it may change column, and one
ranked first or last is kept as near its place as the page can scroll.

### The same choices in every view

**Library**, **Analyze** and **Compare** share their choices: the corpus and a text mixed into it,
the rules, what counts, the feature switches, space and shift. Change one in any of them and the menu carries
it to the others.

**Rules** and **Corpus** share them too: each opens from the menu on the rule set or the text in
force, and one you choose or save there is what the **Library** ranks with, and **Analyze** and
**Compare** count with, from then on. Changes to a rule set count once it is saved. A text chosen in
**Corpus** is analyzed alone, any text mixed in taken off.

A link still opens exactly what it names, and a new visit starts from its link. One that names no
text opens on English news, in every view.

## A key's numbers

Select a key and **Key Numbers** opens under the board, above the **Summary**, headed by the
key’s binding, position and layer: what the key adds to the analysis there. On a phone, or a tablet held upright, it is a
popup instead, which **Key Numbers**, at the right of the **Summary** heading, opens. Either has:

- its share of the presses, the one its tooltip on the board gives (see [Heat](#heat)), and how many
  were made to reach a layer;
- its part of each number that adds up over keys, with that number and the share it makes of it.
  A pair counts half on each of its keys, a combo's share is split between the keys pressed
  together, Effort is the work of its presses and Finger travel the distance its finger
  moved to press it, so the parts of every key add up to the number. The headline numbers come
  first; **Every number** shows the rest. Balances, ratios and word lists have no part per key;
- tap a number to list the pairs and trigrams it counts with the key in them, and tap one of those
  to outline it on the board, which closes the popup;
- for a key that reaches a layer, what it was **pressed for**: the keys pressed right after it,
  each with its share, and on the board of the layer it reaches.

The parts follow an edit at once, an estimate after a swap included; the lists come a moment later.

## Every other number

On a phone, or a tablet held upright, tap a number of the **Summary** to open its details in a popup.
Where others count the same thing another way, or a part of it, as **SFB distance** and **Repeated
keys** do beside **SFB**, ‹ and › under the details step through them, as they do through a board's
layers, and so does a swipe; the count between them says how many there are. Every number is under
one of the Summary's, and those of a custom rule set that none has are under **Other**, the last. Tap
a pair or a word to outline it on the board, which closes the popup.

On a wider screen every number is on the page. Below the board and the summary, under **Numbers**,
they are grouped by what they count:

| Group | What it counts |
|---|---|
| Bigrams | two presses in a row: same finger, scissors, lateral stretches |
| Skipgrams | two presses with one or more between them |
| Trigrams | three presses: alternation, rolls, redirects |
| Usage | how the work is shared between fingers, hands, rows and columns |
| Effort | Effort, and the words that take the most of it |
| Layers | layer taps, one-shots, macros, combos and adaptive keys: what layers cost |
| Other | a rule of a custom rule set whose **Family** is `other`, or that names none |

The **Show** checkboxes above the groups hide the ones you do not need, and **All** shows or hides
every one at once. **Other** has a checkbox, and in **Analyze** a group, only where a number belongs
to it, as the presets have none; **All** covers the checkboxes on show. The choice holds in
**Analyze** and **Compare** alike, and this browser remembers it.

### What a card shows

The **?** by a metric's name says what its card shows: what the metric counts, what its number is
and what it is a share of, which way its badge is better, whose the bars and the hands are, and what
the list is. It reads the rule set the number was counted on, so a rule that a preset or a set of
your own changes is explained as it counts there.

A card's breakdown lists the key pairs or words behind its number. Selecting one outlines its keys
on the board, with a green arrow from each key to the next, and turns the board to the layer they
are pressed on: `→A2ã`, the thumb for Alpha 2
and then `ã`, shows Alpha 2. A layer key is named as on the board, `→A2` for the key tapped for
Alpha 2 and `⇩Symb` for one held for Symbols. A pair that ends on one, such as `a→A2`, is
underlined with dots, and selecting it also opens what that key was pressed for: the board of the
layer it reaches, each key warm by its part of the pair, and the same as a list. Click a card
anywhere else, or its `⤢`, to see it larger; on a phone it is that size already, in its popup. The [metric glossary](../METRICS.md) defines every
number.

The bars are the fingers', but for **Row usage**, **Column usage** and **Keystrokes per layer**,
which draw their own: a bar for each row, top to thumb, for each column a finger reaches, outer
pinky to inner, with the thumbs' presses apart as *Thumb*, and for each layer, named as the layout
names it. Each bar gives its share.

Whose a bar is, and whose **L** and **R** are, depends on what the number counts:

| Number | Each one counts for |
|---|---|
| Single keys: **Finger usage**, both hand balances, **Pinky off home**, the cyanophage-like **Effort** | the finger that pressed it |
| Same-finger numbers: **SFB**, **SFS**, **Repeated keys** | the finger that made both presses: a combo's other fingers get none of it |
| **Alternation with SFS** | the finger its first and last keys share |
| Any other pair or trigram: stretches, scissors, alternation, rolls, redirects | the finger that *ends* it, not every finger in it |

**Finger travel** and the Layouts Doc rules' **Effort** count nothing: their bars and hands are shares
of the distance moved, and of the effort.

So a tall right ring bar on **Redirects** says that many redirects end on that finger, not that it
makes them alone: the heat of the number, and its part of [a key's numbers](#a-keys-numbers), split
each one between all of its keys. A combo's share is split between its fingers, and one of both
hands is in neither **L** nor **R**, but for **Total Hand Balance**, where it is half in each.

The bars share out what was counted, which is not always the number itself. Those of the
cyanophage-like **Effort** are shares of the presses and not of the effort, and those of **SFB
distance** and **Finger movement** are shares of the pairs and not of the distance. Where the number is a gap, as in **Finger usage** and
the hand balances, it is the one between the shares.

### What the badges mean

A badge says how good a number is, in one of five words that mean the same on every metric, whether
more of it is better or less:

| Badge | Bars | Where the number is on a ruler of nine steps |
|---|---|---|
| Great | 5 | the best two |
| Good | 4 | the next two |
| Fair | 3 | the middle one |
| Weak | 2 | the next two |
| Poor | 1 | the worst two |

In the **Summary** the badge has bars under it, more of them the better the number. The good ones are
blue, the middle one grey and the others red, on the badge, on the bars and on the edge of each of [a
key's numbers](#a-keys-numbers). Rest the pointer on a badge for the step it comes from.

A rule's **ruler** is what gives the step: a list of upper bounds, and the name of each step.
A number falls in the first step whose bound it does not exceed, and above the last bound in the
step after it. The steps are named *min*, *very low*, *low*, *mid low*, *mid*, *mid high*, *high*,
*very high* and *max*, as many as the ruler has, and the Keyboard Layouts Doc sets their bounds for
the metrics it covers; LayerBench adds its own for Effort, lateral stretches, layer taps (drawn as
Effort's are, *min* up to 1 tap per 100 symbols and *max* past 15), wasted one-shots and extra keys,
and draws full and half scissors' (**FSB**, **HSB**) and one-hand rolls' (**Onehand**) from the
Doc's: FSB and HSB on the Doc's scissors ruler, drawn on another analyzer's count and carried to
LayerBench's by place among layouts (the cyanophage-like set's full scissors, the playground's, on
one carried to them the same way), and Onehand, the one-hand rolls both ways, on nine equal steps
that fit the Doc's labelled 3rolls. The badge is the step's place on the ruler, split in five from its
best end to its worst, however many steps it has: of three, as the hand balances have, *even* is
Great, *leans* Fair and *heavy* Poor. The best end is the lowest, but for alternation, rolls,
one-hand rolls and the in:out roll ratio, which are the other way round. Inward and Outward rolls appear separately in the Summary, rated higher-is-better on
independent rulers calibrated on bundled layouts. The in:out ratio measures directional preference
separately.
The [glossary](../METRICS.md#bands) lists every band, and says where each comes from.

#### When a layout is not rated

A layout that lacks a letter of `a` to `z` has no badges, no bars and no composite score, in
**Library**, **Analyze**, **Compare** and an exported image: the words with that letter are left out,
so its numbers look better than they are. The numbers themselves stay, under a note, **Not rated**,
that names the letters. For a text whose language is not known, only the letters the text has count.
In **Analyze** the badges go with the edit that takes a letter's last key away, and come back once the
layout has been analyzed with it again. In **Compare** only the side that lacks one is left without
them, and the table names neither side the better.

Any other character a layout lacks leaves the badges alone: a mark, a symbol, an accented letter or
any other past the 26, as `ã` and `ç`, even where the language of the text needs it, and a capital
where **Shift** is on and the layout has no key for it. So does a letter it types only within others,
as `q` in a `qu` key. **Analyze** tells them all, under the numbers and in the
[missing keys](editing.md#missing-keys). The letters a language needs are told on the Library's card
and under each side's numbers in **Compare** too, and not in an exported image.

The ruler is part of the rule set. Every rule carries its own, so two sets can rate the same number
differently, and a custom set keeps the rulers it was saved with and edits them in **Rules**. Click
the badge of **Effort** or **SFB**, on a Library card, in the summary, on its card or in Compare, and
[the rulers](#the-rulers) open at the one for the rule set the number was rated on.

## The rulers

Effort and SFB are the two numbers every scored Library card shows. Their badges lead here. Each
rule set draws them as follows.

### The Layouts Doc rule set

**SFB.** The Doc's table gives SFB six bounds, *min* to *mid high*, and a dash under *high*, *very
high* and *max*; none of its layout tables has an SFB past 1.242 (Engram's). The first five bounds are
the Doc's. For what the dashes leave open LayerBench carries the Doc's sequence on, whose steps grow
0.10, 0.11, 0.14, 0.20, 0.30, and then 0.45, 0.66 and 0.94, and each number begins the name it is
given: *high* above 1.825, *very high* above 2.485, *max* above 3.425. *Mid high* therefore runs to
1.825, past the 1.375 where the Doc ends it, and every SFB in the Doc's own tables keeps its
category.

| Step | SFB up to | Badge |
|---|---|---|
| min | 0.525 | Great |
| very low | 0.625 | Great |
| low | 0.735 | Good |
| mid low | 0.875 | Good |
| mid | 1.075 | Fair |
| mid high | 1.825 | Weak |
| high | 2.485 | Weak |
| very high | 3.425 | Poor |
| max | above 3.425 | Poor |

Colemak-DH reads 1.133 on the English sample, which cannot type the apostrophe its author puts past
the 34 keys, where the Doc has 1.177: *mid high*. Dvorak, about 2.2, is *high*, and Qwerty, about
5.4, *max*.

The Doc's bounds came from numbers counted without the space bar and with capitals folded, as a share
of the letters typed, and these rules count SFB the same way, so with **Space** and **Shift** off the
step is the Doc's band for the Doc's number. Turn them on and the SFB includes pairs the Doc never
had, such as Repeat then space on one thumb or the Shift presses, so its band can differ from the
Doc's for the same layout, though it is still a share of the letters. SFS, scissors, redirects and
pinky off keep the next name after their last threshold, as the Doc's own layout tables name those
values. SFS is not counted as the Doc's: it is a share of the text's skipgrams, over one skipped key,
where Genkey divides by the letters and counts skips of up to nine keys, each half as much as the one
before. The glossary has the figures.

**Effort.** LayerBench's own, on the same nine steps: *min* up to 71 and *max* above 106, and between
them the progression of the Doc's SFB bounds (0.525, 0.625, 0.735, 0.875, 1.075, 1.375, 1.825,
2.485, whose steps of 0.10, 0.11, 0.14, 0.20, 0.30, 0.45 and 0.66 each grow, by a tenth at first and
by about half from the fourth) at the same relative places, rounded to whole numbers: narrow where
the layouts cluster, wide where only the worst are. The SFB ruler above leaves 1.375 out, its *mid
high* running to 1.825, and Effort's keeps it, so the two are not step for step the same. On the
English news sample, 100,000 symbols, the layouts that come with the app run from Finch's 70.7 to
Qwerty's 123.6: Aptmak, at 73.4, is *low*, Colemak-DH, at 76.0, *mid low*, Colemak, at 77.6, *mid*,
Romak, at 83.9, *mid high*, Dvorak, at 92.0, *high*, and only Qwerty is *max*. Another text or sample
moves them a little.

| Step | Effort up to | Badge |
|---|---|---|
| min | 71 | Great |
| very low | 73 | Great |
| low | 75 | Good |
| mid low | 77 | Good |
| mid | 81 | Fair |
| mid high | 86 | Weak |
| high | 94 | Weak |
| very high | 106 | Poor |
| max | above 106 | Poor |

### The cyanophage-like rule set

Cyanophage rates nothing: his playground prints SFB (Qwerty 4.38% on his own word list) and Effort
(1258.15) as plain numbers, with no bands or categories. The one ramp it draws for same-finger bigrams is a finger's bar
in the finger view of the SFB panel, from grey to a pale red that stops getting redder at 2.117% of
the text (`red = 128 + 6000 × share`, clamped to 255). The same constant colours his per-finger
skipgram bars, so it is a general ramp and not one he set for SFB, but it is the nearest thing to a
reference there is, and this set's SFB ruler is drawn on it: nine equal steps from nothing to where
it stops, 0.235 apiece, the ninth, *max*, from 1.881 on. It is one finger's share that his ramp
colours and this reads it as a layout's total, which is LayerBench's assumption and not his.

| Step | SFB up to | Badge |
|---|---|---|
| min | 0.235 | Great |
| very low | 0.47 | Great |
| low | 0.706 | Good |
| mid low | 0.941 | Good |
| mid | 1.176 | Fair |
| mid high | 1.411 | Weak |
| high | 1.646 | Weak |
| very high | 1.881 | Poor |
| max | above 1.881 | Poor |

These rules divide by keystrokes, with a space per word, and count the characters a layout cannot
type as keystrokes too, as he does (on the English sample, `'` and `-` are some 0.6% of the
characters, which a 30-key layout without those keys does not type), so the same layout reads lower than under the Layouts Doc's:
Colemak is 0.93 on the English sample, *mid low*, Dvorak 1.81, *very high*, and Qwerty 4.45, *max*.
Given the text as LayerBench types it, ten layouts whose thumb only shifts read here what his
playground prints, to his two decimals: SFB, its two-row part, lateral stretches, skipgrams,
scissors, weak redirects and Effort (see [the cyanophage check](../research/cyanophage-e2e.md)).
How far that holds for other texts and layouts is in that note.

**Effort.** He has no ruler for his, so this one is LayerBench's, drawn as the Layouts Doc set's is,
with *min* up to 400 and *max* above 900. On the English news sample the layouts that come with the
app run from Magic Romak's 353 to Qwerty's 1238: Romak, at 456, is *mid low*, Colemak-DH, at 520,
*mid*, Colemak, at 626, *high*, Dvorak, at 762, *very high*.

| Step | Effort up to | Badge |
|---|---|---|
| min | 400 | Great |
| very low | 426 | Great |
| low | 454 | Good |
| mid low | 489 | Good |
| mid | 540 | Fair |
| mid high | 617 | Weak |
| high | 732 | Weak |
| very high | 900 | Poor |
| max | above 900 | Poor |

### Custom rule sets

A custom rule set carries the rulers it was saved with, and its badge for Effort or SFB leads to
[The rulers](#the-rulers). The bounds belong to the set, so one saved with other bounds keeps
them, and its badges rate by them, until they are changed in **Rules**, under **Bands (upper
bounds)**. A set made from one of the presets above starts with that preset's rulers. A link that names a
custom set needs it to be saved in the browser or account that opens it; **Share** → **Link** carries
layouts only, never a rule set (see [Sharing a link](saving.md#sharing-a-link)).

Hand balance is read as the Doc reads it, from the share of the keystrokes each hand's fingers type:
a thumb's presses, a letter, a tap or the space bar, are left out. The Doc prints whole percents and
files a split under the one it prints: *even* up to a 52-48 split, *leans* up to 55-45 and *heavy*
past that, so 52.4-47.6 is still *even* and 55.6-44.4 is *heavy*. The shares are not rounded here,
the bands end at 5 points of difference, a 52.5-47.5 split, and at 11, a 55.5-44.5 one. The card
shows that difference (**Hand Δ** in the summary strip) and the two shares. The Doc names no
category past *heavy*, so a 70-30 split is still *heavy*. **Space** does not move it, nor the
trigram categories, pinky off, home row or inner column, while words are kept apart, as both presets
keep them: the Doc gives its numbers disregarding space, since the thumb that types it would move
each hand's share by about nine points, one way or the other (§16.4.5), and its rulers are drawn on
numbers without it. [The research note](../research/hand-balance-bands.md) has the Doc's rows.

## Rules and their sources

Every number is a rule: plain data that says which key sequences count, and how. **Rules** lists
them. Each can be turned off, given other bands and a score weight, or removed, and new ones can
be composed; anything else, such as a key's cost, is changed in the set's **JSON**. Whether the space
key counts is not the set's to say: **Space**, where layouts are analyzed, decides it. A custom rule set is
saved like a layout, and offered by its name beside the presets wherever layouts are analyzed.
A link that names a custom set needs it to be saved in the browser or account that opens it;
**Share** → **Link** never carries a rule set, nor a corpus (see [Sharing a link](saving.md#sharing-a-link)).

Every built-in rule names where its definition comes from: a section of the Keyboard Layouts Doc,
a line of another analyzer's code, or the glossary where the rule is LayerBench's own. Open
**Sources** under a rule in **Rules**, or on its card in **Analyze**. Under a preset that changes the
rule, what the preset follows for it comes first; what the preset follows as a whole is under the
rule set's description in **Rules**. A rule of a custom set, or one edited in **Rules**, shows the
sources of the preset's rule it still counts as, so a copy of the cyanophage-like set cites what that
set follows; a rule changed into none of the presets', by its definition or by a setting of the set
such as **Word boundary** or **Skip weights**, shows the built-in rule's sources, and says so. Each list ends with
[how LayerBench uses its sources](../METRICS.md#implementation-and-attribution): what it shares with
them, what it adopts for compatibility, and what is its own.

### Presets

A preset is a rule set that follows a published source: *Layouts Doc*, the default, follows the
Keyboard Layouts Doc's definitions and bands, and *cyanophage-like* reproduces selected conventions
of cyanophage's playground, so that the two give comparable numbers. The
[glossary](../METRICS.md#presets) says what each one changes, and
[where the methods differ](../METRICS.md#where-the-methods-differ).

### Writing a rule

The **Composer**, near the bottom of **Rules**, above **JSON**, builds a rule from conditions on a sequence of
presses (same finger, rows apart, a thumb among them) and a way to count them. The whole vocabulary
is in the [glossary](../METRICS.md#rule-vocabulary). It does not add a rule with an id the set has
already, and says which rule has it; a rule given no id takes one the set does not have.

### A rule set with a problem

A rule set that says something LayerBench would report wrongly, or could not count, is refused:
bounds that do not go up, fewer band names than bands, a stat rule naming a stat LayerBench does not
compute, two rules with one id, and, in a rule that is on, a skip other than 1, 2 or 3, a key past the
rule's sequences, or a global of the wrong kind. The [glossary](../METRICS.md#what-a-rule-set-is-refused-for)
lists them. **Import (replace current)** does not take such a set, and says what is wrong and where.
**Rules** lists the problems of the set it shows at the top of the page and under each rule, by the
rule and the field, and **Save** does not save it until they are fixed, so a rule turned on that
LayerBench could not count, or bounds typed out of order, never reach what is saved.

A rule set saved with one of these problems before they were refused opens in **Rules** as it was
saved, with its problems listed, and nothing is saved over it. **Analyze**, **Compare** and the
**Library** say that it needs fixing in **Rules**, and give no numbers for it until it is saved fixed.
To fix a problem: correct the bounds under **Bands (upper bounds)**, which also drops band names that
no longer reach every band; remove either of two rules with one id; turn off or remove a rule
LayerBench could not count; remove a stat rule whose stat LayerBench does not compute; or
**Export current**, correct the JSON and **Import (replace current)**. Then **Save** it.

Two saved rules with one id are a problem only where LayerBench reads a number by that id: a
built-in rule's, or one a ratio of the set names. Any others, such as two rules composed with no id
on different visits, need nothing from you. Unless it has another problem, the set opens and is
analyzed, with the first rule as it was and each later one given an id of its own: a second
`custom_1` becomes `custom_2`. **Rules** says which rule has which id, and what is saved keeps the
old ones until you **Save** the set over it.
