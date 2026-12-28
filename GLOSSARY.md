# LayerBench

Keyboard layout analyzer for complex keymaps. It types a text on a keymap using ZMK semantics and
measures the presses. The metrics themselves are defined in the [metric glossary](docs/METRICS.md);
this one names what the app works with.

## Language

**Alpha layer**:
A layer on which at least one key types a letter from a to z by itself, not as part of a macro. Most
layouts have one; a second makes a layout Special.
_Avoid_: letter layer, alphas

**Analysis settings**:
What a layout is analyzed on: the text, how it is read (case and which characters count), the sample
taken from it, the features the layout is typed without, the rule set, and whether space is counted.
Every view that shows a layout's numbers analyzes it on its analysis settings, and the same settings
give the same numbers wherever they are used.
_Avoid_: request, request options, scoring options

**Base**:
The layout a variant is of: a bundled, a community or a custom one, never another variant. It does not
know its variants: its document, and so whatever is sent of it, says nothing of them.
_Avoid_: parent, original, source

**Binding**:
What a key does on one layer, or a combo does when its keys are pressed together: types a symbol,
reaches a layer, holds a modifier, or is a bigger key made of parts.
_Avoid_: action, mapping, keycode

**Bundled layout**:
A layout that comes with the app, as its author designed it: neither one the user keeps nor one the
community submitted. The Library lists it beside those, and the **Bundled layouts** switch, in Rank
and filter, leaves such layouts out of the list.
_Avoid_: library layout (the Library lists all three kinds), built-in layout, stock layout

**Category**:
Where the Library files a layout, so that the list can be kept to the ones you want: Standard, Thumb Alpha or
Special. It follows from the layout's own keys, whoever made it, and nothing on its default layers
counts toward it; the layers its author defines, Numbers and Symbols among them, do. Bundled,
custom and community are where a layout came from, not categories.
_Avoid_: family, type, group, class

**Community layout**:
A layout someone submitted and the maintainer accepted. The Library lists it beside the bundled
layouts, marked as from the community, as it was submitted and in the category its keys give it.
_Avoid_: contributed layout, user layout

**Copy up**:
Sending GitHub the custom documents this browser holds that GitHub lacks, or holds an older copy of.
Where both hold a document, GitHub's copy is the one opened. Before it sends, it deletes here the
unchanged copies of documents GitHub records as deleted, by another browser, and asks about changed ones;
a copy up the user asks for, of everything or of one document, asks about each of those instead.
_Avoid_: sync, push, upload

**Custom document**:
A layout, rule set or text the user keeps, saved in this browser and, once they sign in, on GitHub
too, under an id that follows its name. A link names it by `custom:<id>`; where it is not saved it
does not open, and nothing opens in its place. A link with `saved:<id>` does not open either. A rule
set saved with a problem, something it says that would be reported wrongly or could not be counted,
opens only in Rules, with the problem named, to be fixed; nothing is analyzed on it until it is. What is
kept beside a custom layout for a proposed change is stored the same way, but is not a custom
document of its own: nothing opens it. Nor is a variant, a layout kept beside another one.
_Avoid_: saved document, stored document, saved item

**Custom layout**:
A custom document that is a layout. Besides `custom:<id>`, a link can name it by its id alone, or
carry it whole with its id inside, which opens as the custom layout wherever it is saved, as one
not saved where its contents differ, so that Save saves over it (the owner's decision, 2026-11-13).
One opened before the storage that has it could answer is looked for again, when Save is pressed and
when the storage under the page changes (signing in), and is that custom layout once it is found.
_Avoid_: saved layout, stored layout, my layout

**Default layers**:
The layers a layout you make can start with, besides its own, so that it can type every letter and
symbol: Accents, Numbers and Symbols, and Extras for whatever those cannot hold. Accents holds the
dead keys, and the letters and accented letters the supported languages need; Extras comes on while
Numbers and Symbols are both held. A layout with them holds Numbers on its left inner thumb and
Symbols on its right inner one, so Extras is both inner thumbs, in either order, and Accents comes on
from a combo on two thumbs. A bundled layout is its author's design and has none.
_Avoid_: standard layers, common layers, shared layers

**Draft**:
A layout's unsaved edits, normally carried whole in its link after the `#`. A draft too large for
that link stays in the tab instead and cannot be opened after a reload or in another tab. The tab that made a draft knows
which custom layout or variant its edits were made on, so saving it saves that, or which bundled or
community layout, so saving it offers to propose the change. Anywhere else the draft is known by
the id it carries, its custom layout's or variant's: where that is saved, the draft is it with edits not saved,
and saving it saves over it; elsewhere, and for a draft of a layout never saved, it is a layout of
its own.
_Avoid_: unsaved copy, working copy

**Duplicate**:
A layout in Analyze copied as a custom layout of its own, under a name asked for, and opened: the
Layout bar's **Save as copy**, beside Save. The copy is the layout as the editor shows it, unsaved edits
included, and the layout it was made from is left as it was last saved. Two custom layouts never
share a name, so a name another has is refused and there is no overwriting it. Save makes a copy
too, of a layout that is not stored here, but keeps the editor on it. A layer, and a step of a
macro, have a Duplicate of their own.
_Avoid_: clone, fork

**Edit**:
One change an author makes to a layout, taken whole: keys bound, swapped or sent to another layer; a
layer added, removed or moved; a combo added or changed. It either lands, leaving a layout that can
still be drawn, or is refused with its reason and leaves the layout as it was; one with nothing to
change changes nothing. Undo takes back one edit that landed at a time.
_Avoid_: action, operation, op, mutation

**Home row mods**:
Modifiers held on the home row's finger keys, each key still typing what it typed when tapped. A
bundled layout has them where its author's keymap holds them: Magic Romak its home block mods, as
the keymap calls them (Ctrl, Alt and Shift from the ring finger in, and Gui, with or without Shift,
on the bottom row), and a layout whose author's keymap holds its layers on the home row its
author's modifiers.
_Avoid_: HRM, home-row modifiers

**Kind of key**:
A sort of binding as the editor offers it. One kind can stand for several bindings that differ only
in how they act, as Layer stands for momentary, one-shot, toggle, to-layer and auto. It is not the key
kind a rule matches (`key_kind`), which is what a press counts as in the analysis.
_Avoid_: binding kind, key type

**Languages**:
The languages a layout is for, which Analyze and the Library hold it to: one for Spanish that has no
`ñ` is told so on any text. A bundled layout is for the languages its author states, English when
it states none. In the Library (its filter, counts and chips) a layout that names none is read as
one for English; a new layout, and one imported from text or keymap-drawer, starts as one for
English. The Library's **Languages** filter lists the layouts for any language ticked. **Measure
languages**, in Settings in Analyze, adds the languages a layout types every letter of and performs
well in: its Effort on the language's news text is in the better half of the bundled layouts'.
_Avoid_: locales, tags

**Layout session**:
The layout open in Analyze, from the moment it is opened until another is: which custom layout or
variant it is, if any, or which bundled or community layout it came from, its draft, and the link that carries
it. Its own changes to the link never open it again; any other link does, even one naming the same
layout.
_Avoid_: open layout, editor state

**Layout's link**:
Where a layout comes from: its author's keymap, firmware or page, as one http or https URL, set in
Settings as **Link**. Optional everywhere, a bundled, community or submitted layout included. It is
not the link that carries a layout in the app, which names it or holds it after the `#`.
_Avoid_: source, source link (in the format)

**Learn**:
The mode of the Train page that teaches a layout a few characters at a time: it starts with the
language's most used letters and unlocks another once every one so far reaches the target speed and
accuracy. The text waits for the right character.
_Avoid_: lesson mode, course, guided mode

**Main thumbs**:
The two innermost thumb keys of each hand. With the default layers, the left inner one holds
Numbers and the right inner one Symbols, and the two outer ones pressed together turn on Accents.
_Avoid_: thumb cluster, home thumbs

**Mix**:
A text made of two corpora, sentence by sentence, each in its share.
_Avoid_: blend, combined corpus

**Part**:
A binding inside a bigger key: the tap and the hold of a tap-hold, an adaptive key's default and what
each of its branches types, a tap dance's binding for each number of taps, a morph's plain and
changed binding. It is not a key's part of a number, which is what the key adds to a number that
adds up over keys.
_Avoid_: arm, sub-binding

**Plain part**:
The part a key amounts to when nothing chooses another: a tap-hold's tap, a layer-tap's tap, a
morph's plain binding, a tap dance's first tap, an adaptive key's default. What the board draws on a
key, and what the editor keeps when a key changes kind, are read from it. A key that only holds, a
layer (`&mo`) or a modifier, is its own plain part, but the board draws it as a hold, under a tap
that types nothing.
_Avoid_: resting part, default, base binding

**Press**:
One key, or one combo, pressed on a layer while typing a text, with what it did: the symbols it typed,
the modifier it held, or the layer it reached. Presses alike in all of that are the same press, however
often they happen. The Repeat key is the exception: its presses are alike whatever letter they repeated,
and are named `⟳`.
_Avoid_: logical key, event, keystroke record

**Press log**:
Everything typing a text on a layout pressed: each press, how often it came, and which presses came
together within a word. Every number about the layout is read from it.
_Avoid_: simulation tables, registry, typing record

**Progress**:
How fast and how accurately someone types each character of a layout, kept for that layout in this
browser. Learn and Test both add to it. When the layout changes, a character starts over only if the way
it is typed changed.
_Avoid_: stats, history, score

**Promote**:
To make a custom layout of a variant, as the editor shows it, under a name asked for, which is then
open. The variant is kept, or removed once the custom layout is stored. Nothing else makes a custom
layout of a variant, so one is promoted before it is submitted.
_Avoid_: publish, convert, detach

**Proposed change**:
Changes to a bundled or community layout, proposed for everyone by a pull request that names who
sent them. They are saved meanwhile as a custom layout marked proposed, with the pull request kept
beside it, under its id: merged and in the app that is open, the Library has the change and the copy
goes; merged but not in that app yet (its deploy takes a quarter of an hour or so; a community layout needs none), the copy stays, marked merged, and
goes when the app is loaded again; closed, the copy stays a custom layout of its own.
_Avoid_: suggestion, update request, patch

**Ranking**:
The Library's order of layouts by their numbers, on the analysis settings in its link with the sample
capped at 100,000 symbols.
_Avoid_: leaderboard, scores list

**Special feature**:
Something a layout's keys do beyond typing, reaching a layer or holding a modifier: an adaptive key, a
macro, an alt repeat or a mod morph. A sentence space, which changes with the key before it, counts
as an adaptive key.
_Avoid_: magic, advanced key, extra feature

**Share link**:
The address offered by **Share** on the **Link** tab in **Analyze** or **Compare**. It shares layouts and nothing of the
analysis: the layout, or the two of a comparison in order, its contents if it is custom or edited, and
the layer each shows. The text, rule set and every other setting stay with the sender, and whoever opens
the link uses their own, or the defaults. The **Image** tab can print one of the same links for the view:
its **Public link**, else a short link already made for it, else its **Regular link** where that is
short enough.
_Avoid_: analysis link, snapshot link

**Regular link**:
The long address of a **Share link**, on this site, that needs no account. It holds the layouts
itself, custom ones after the `#`.
_Avoid_: portable link

**Public link**:
The readable address on `layerbench.github.io` of an unchanged bundled or community layout, or of a
comparison of two, on their first layers. It follows the layout as currently published and holds no
copy of it.
_Avoid_: public alias, static link

**Short link**:
Also called a stored link. It is made only after the user agrees to publish it, on the **Link** tab of **Share**, and is a public, unlisted link to the layouts of an Analyze layout or
Compare pair, their contents, order and layers, without their analysis settings. The one made for a view
is reused by both tabs.
Anyone with the link can open it; inactive links are removed monthly after a year.
_Avoid_: private link

**Special layout**:
A layout with a special feature or more than one alpha layer. A
bundled one is its author's design, with its author's own layers where its author defines them,
and may bend any rule the other categories follow.
_Avoid_: exotic layout, advanced layout

**Standard layout**:
A layout that is neither Special nor Thumb Alpha: no special feature, no thumb alpha, at most one
alpha layer.
_Avoid_: regular layout, classic layout, normal layout

**Submit**:
Proposing a custom layout as a community layout: it goes to the maintainer for review, and joins the
Library when the maintainer accepts it.
_Avoid_: publish, contribute, share

**Test**:
The mode of the Train page that measures typing on a layout: one run, ended by the clock or by a number
of words, on a text chosen. The typist goes on past a mistake, and may go back to fix it.
_Avoid_: exam, race, benchmark

**Thumb alpha**:
A letter from a to z that a thumb key types on an alpha layer.
_Avoid_: thumb letter

**Thumb Alpha layout**:
A layout like a Standard one, but with at least one thumb alpha.
_Avoid_: thumb-letter layout

**Training**:
Learning a layout, or testing one's typing on it, on a keyboard that already runs it: on the Train
page, in Learn or in Test. The page reads the characters the keyboard sends, never the presses behind them, and asks only for
what the layout types.
_Avoid_: practice, tutor, emulation

**Variant**:
A whole layout its owner keeps beside another one, its base, stored as a document of its own that
names the base. Making one, or saving one, makes no custom layout: only Promote does. A link names it
by `variant:<id>`, which opens only where it is stored, and a link that carries it whole has that as
its id, so it is never taken for a custom layout: where it is stored that link opens it, and
elsewhere a layout of its own. The Library lists it on its base's card, where it can be the one
ranked, and nowhere else. It follows its base through a rename, is deleted with a custom one, and
outlives a bundled or community one that is removed.
_Avoid_: version, copy, alternative, fork

**ZMK module**:
Firmware outside stock ZMK that a keymap adds for a behaviour stock ZMK lacks. An adaptive key, an
alt repeat, an auto layer, a morph on a layer or after a sentence, a sentence space, a Unicode key
and sentence case each need one; every other kind the editor makes is stock ZMK. The editor and the
guide name and link the module.
_Avoid_: plugin, extension, add-on
