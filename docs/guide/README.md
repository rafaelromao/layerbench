# Guide

**Keyboard layout analyzer for complex keymaps.**

LayerBench types a text on your keymap the way your keyboard's firmware would, and measures how
comfortable that typing is. Layers, one-shots, tap-holds, adaptive and repeat keys are all part of it.
Everything runs in your browser, and none of your work leaves it unless you sign in with GitHub to
keep it in your own account.

1. **Pick a layout.** The site opens on **Library**, first ranked by Effort; choose one, or bring
   your own from a [keymap-drawer file](importing.md).
2. **Read two numbers.** On **Analyze**, *Effort* is how far the fingers move to type the text, and
   *SFB* how often one finger presses two keys in a row. Lower is better for both.
3. **Change a key.** On **Analyze** too, tap or click a key and choose what it does. Every change
   is kept as you make it, every number follows it, and **Undo** (↶) takes it back, with what the
   last change did to both numbers beside it.
4. **Compare.** **Compare** puts two layouts side by side, number by number.

Each topic below starts short. Open it for more, and follow its links for the rest.

## Reading the numbers

Every layout gets the same two headline numbers, wherever it is shown:

- **Effort**: how far the fingers move to type 100 characters, in key widths, with every press
  counted, thumbs and layer keys included, scissors and stretches added, and slow fingers costing
  more. [Effort and SFB](analyzing.md#effort-and-sfb) says when two Efforts compare.
- **SFB**, same finger bigrams: how often one finger presses two different keys in a row.

**Library** sorts layouts by either, or by name or home row. The other numbers, and how each is
worked out, are in [Analyzing a layout](analyzing.md).

The definitions follow the Keyboard Layouts Doc. The *cyanophage-like* rules have
cyanophage's cost for each key as their Effort, and reproduce selected conventions of his playground,
for numbers that compare with its. What LayerBench takes from each source, and what is its own, is in
[Implementation and attribution](../METRICS.md#implementation-and-attribution).

## Editing keys and layers

Tap or click a key on the board, in **Analyze**. The editor beside it (under it, on a phone) shows
what the key does, with a row of tiles (*Symbol*, *Layer*, *Tap-hold*, *Adaptive* and more) to make
it something else; what it adds to the numbers is under the board, or
behind the **Key metrics** button by the **Summary** on a phone.

Drag a key onto another to swap them. Layers can be renamed, reordered, duplicated and removed.
[Editing a layout](editing.md) has the details.

## Special keys

A key can do more than type a letter. It can reach a layer while held, work once on the next key,
repeat the key before it, or type something that depends on it. [Special keys](special-keys.md)
shows how each is drawn on the board and made in the editor.

## Importing and exporting

A [keymap-drawer](https://github.com/caksoylar/keymap-drawer) YAML file, pasted, chosen or fetched
from its GitHub address, brings a whole keymap in, and you choose which of its layers to take. The
editor writes one back out, as well as LayerBench's own JSON. See
[Importing and exporting](importing.md).

## Keeping and sharing your work

Start a layout, import yours, or open one in **Analyze**, change it and **Save** a copy, and it joins
**Library**; **Save** keeps your edits to it, and **Save as copy** copies the layout in hand under a new
name. **New variant** keeps a variant of a layout beside it, for you alone. Your custom layouts, rule sets and texts stay in this browser. Sign in with GitHub, under
**Storage** in the header, to keep them in your GitHub account too, in secret gists. The address keeps what you are looking at, so a reload or Back returns to it, and **Share link** shares the layouts alone,
saved or not, for the reader to look at on their own settings; the **Export** button, beside **Heat**, makes a picture of the board to post where a link will not do. A custom text or rule set opens only where it is saved. A custom
layout can join the Library, for everyone, by a pull request. See [Saving and sharing](saving.md).
