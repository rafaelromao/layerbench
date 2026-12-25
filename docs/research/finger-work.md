# Finger work: the Layouts Doc rule set's Effort

What the Layouts Doc rule set's **Effort** (`effort`, `packages/core/src/rules/finger-work.ts`)
counts, what each part rests on, what it was checked against and what it does not know. The sources
are the Keyboard Layouts Doc (3rd edition, read through its `/mobilebasic` view), and Genkey and
Oxeylyzer at the commits named below.

## What it is for

One number that ranks layouts by the work of typing a text. It has to:

- be read out of the Doc, which measures distance from where the finger is, not from the home row
  (§4.6), and gives no cost to a key;
- count layers, tapped or held, thumbs, scissors and stretches;
- say more than SFB, which the page shows beside it;
- favour no layout. Every part and constant of the number is a source's, or LayerBench's reading named
  as such below, and nothing in it names a layout or a letter. Only the two ends of its ruler are set
  on where layouts fall ([Bands](#bands)).

## What it counts

One unit, the distance fingers move, in key widths, per 100 characters typed, space included.

| Part | Rule | Source |
|---|---|---|
| Rest | A finger rests on the middle row of its own column; a thumb on the space bar it presses, else its innermost key | Doc §1.2; the thumb is LayerBench's |
| Reach | Each press costs the way to the key from where the finger is | Doc §4.2, §4.6 |
| Return | After 0, 1, 2 or 3 presses in between, 1, ½, ¼ or ⅛ of the way is from the finger's last key and the rest from home; after more, all from home | Doc §4.5 for the idea, §4.6 for the weights; reading them so is LayerBench's |
| Press | Every press costs a key's depth, 0.21: 4 mm of travel on keys 19.05 mm apart | Genkey adds a travel for each press too, 0.01 by default; the depth is a standard switch's |
| Holds | A held key costs one press, and its finger is on it until it lets go | LayerBench's |
| Scissors | The rows between the two keys, 1 for adjacent fingers, 0.5 for others, half on each finger | Doc §6.2, §6.7; the weights are the ones FSB and HSB have |
| Stretches | The columns between the two keys past the fingers' own, half on each finger | Doc §7.2 |
| Fingers | All of it, times how much slower the finger is than the index | Genkey's keys per second: index 5.5, middle 4.8, ring 3.6, pinky 1.5; thumb 4.8, LayerBench's |
| Combos | Each of its keys in full, and a scissor or a stretch between each of its fingers and the finger of the press before or after it | LayerBench's: see [What a combo costs](#what-a-combo-costs) |

Alternation, rolls and redirects are left out: the Doc calls them preference, and each has a rule.
A same finger pair has no penalty of its own. It costs the way between its keys.

### How fast each finger is

The Doc ranks the fingers and gives no figure. It prefers the index and the middle finger for SFBs
(§4.1), calls them strong and the ring finger and the pinky weak (ch. 8), and calls the thumb "a strong
finger" (§12.3).

- **The four fingers are Genkey's** (`KPS` in `config.toml`, at `f1f4173`). It is the analyzer the Doc
  links for finger speed (§4.6), and the one its SFB, SFS, alternation, rolls and redirects are from
  (§13.3). Genkey's page calls the figures how dexterous each finger is, first based on keys per
  second, and does not say how each was found.
- **The thumb is LayerBench's reading of the Doc.** Genkey has none. As a strong finger it has the
  lower of the two strong fingers' speeds. Oxeylyzer, the other analyzer §4.6 names, has 3.3, slower
  than the ring finger (`Config::with_defaults`, at `5a85ca0`), which is not what the Doc says of it;
  its others are Genkey's but for the pinky, 1.4.

### What a combo costs

The Doc and the analyzers it names have no combos, so how one counts is LayerBench's.

- **Every finger of it moves**, so each goes its own way and presses its own key: a combo costs what
  its keys would cost together. The Keystroke-Level Model counts every key of a chord too, Finger
  travel has the whole way of each finger, and what is typed is chosen by how many keys it takes.
- **Each finger is pulled apart like any other.** One that a combo leaves on the top row, before a
  key two rows down, makes the scissor it would make after a key. A finger that presses two of the
  combo's keys pays for both, and is pulled apart once: from the one it is pulled from the most.
- **Time says less.** Keys pressed together overlap: five people practised on a one-handed chording
  keyboard took 354 ms for a chord of two buttons and 244 ms for one button ([Lyons, Plaisted and
  Starner](https://sites.cc.gatech.edu/fac/Thad.Starner/p/030_10_MTE/twiddler-iswc.pdf), §2.2), 1.45
  times and not twice. This number is of movement, and two fingers move.

A combo can still be the lighter way. On the top row, the ring and middle fingers together cost 3.24
from rest and the pinky's corner 4.44, the pinky being so much slower. With what the pinky types in
its corners put on such combos, the Effort of each of the 21 bundled layouts on the 3x5+2 board with
one layer and no combo falls, by 3.0 on average.

## Where the bundled layouts fall

English news, 100,000 symbols, the Library's settings. The last two columns are the places on
Portuguese news, and on English under the cyanophage-like set's Effort.

| Place | Layout | Effort | Band | Portuguese | cyanophage-like |
|---|---|---|---|---|---|
| 1 | RSTHD | 70.3 | min | 4 | 28 |
| 2 | Finch | 70.6 | min | 1 | 17 |
| 3 | Aptmak | 73.3 | low | 2 | 4 |
| 4 | Magic Romak | 75.6 | mid low | 3 | 1 |
| 5 | Colemak-DH | 76.0 | mid low | 10 | 22 |
| 6 | Bird | 76.4 | mid low | 13 | 5 |
| 7 | Uno | 76.8 | mid low | 5 | 30 |
| 8 | Hands Down Gold | 76.8 | mid low | 12 | 23 |
| 9 | Colemak | 77.6 | mid | 8 | 33 |
| 10 | T-34 | 78.2 | mid | 33 | 25 |
| 11 | Bird 30 | 78.3 | mid | 20 | 13 |
| 12 | Graphite | 79.1 | mid | 15 | 14 |
| 13 | Cem Aksoylar's Colemak-DH | 79.4 | mid | 14 | 26 |
| 14 | Dusk | 81.3 | mid high | 17 | 16 |
| 15 | Night | 81.5 | mid high | 19 | 18 |
| 16 | Nerps | 81.6 | mid high | 27 | 21 |
| 17 | Hands Down Vibranium | 82.0 | mid high | 24 | 12 |
| 18 | Magic Sturdy | 82.7 | mid high | 25 | 31 |
| 19 | Enthium | 82.8 | mid high | 11 | 10 |
| 20 | Sturdy | 83.2 | mid high | 22 | 29 |
| 21 | Hands Down Promethium | 83.8 | mid high | 30 | 7 |
| 22 | Romak | 83.9 | mid high | 6 | 8 |
| 23 | Canary | 84.2 | mid high | 18 | 19 |
| 24 | Focal | 84.2 | mid high | 23 | 24 |
| 25 | Hands Down Neu | 85.3 | mid high | 7 | 27 |
| 26 | Gallium | 85.5 | mid high | 29 | 20 |
| 27 | Ben Vallack Piano | 85.5 | mid high | 16 | 2 |
| 28 | Sunlight | 88.5 | high | 26 | 11 |
| 29 | Nordrassil | 89.0 | high | 9 | 9 |
| 30 | SNTH | 89.1 | high | 31 | 3 |
| 31 | APTv3 | 89.4 | high | 21 | 15 |
| 32 | Dvorak | 92.0 | high | 28 | 34 |
| 33 | Engram | 92.9 | high | 32 | 6 |
| 34 | Recurva | 95.3 | very high | 34 | 32 |
| 35 | Qwerty | 123.6 | max | 35 | 35 |

On average 56% of the number is reach, 38% presses and 6% scissors and stretches. Its rank
correlation over these layouts is 0.04 with the cyanophage-like Effort, −0.13 with SFB, −0.06 with
SFS, −0.12 with LSB, 0.29 with FSB and 0.65 with pinky off.

## How much each constant matters

The same 35 layouts, with one constant changed at a time. ρ is the rank correlation with the rule as
it is, and the last column the most places any layout moves.

| Change | ρ | Most places moved |
|---|---|---|
| A 3 mm key depth | 1.00 | 2 |
| Fingers home at once after any other press | 0.99 | 2 |
| Thumb 5.5, as fast as the index | 0.99 | 5 |
| A combo's cheaper keys at half | 1.00 | 1 |
| Oxeylyzer's weights | 0.98 | 7 |
| No scissors or stretches | 0.98 | 5 |
| Key depth doubled | 0.98 | 4 |
| Thumb 3.3, as Oxeylyzer has it | 0.97 | 8 |
| Scissors and stretches counted twice | 0.97 | 8 |
| No key depth | 0.96 | 9 |
| Fingers still at their last key after three presses | 0.96 | 14 |
| Pinky 3, twice as fast | 0.85 | 12 |
| Finger weights nearer Colemak Mod-DH's (1, 1.1, 1.3, 1.6, the thumb as it is) | 0.81 | 14 |
| Every finger alike | 0.60 | 17 |

So the parts that are LayerBench's own, the return home, the depth, the combos and the thumb's
speed, change the order little. **How slow each finger is decides most, the pinky above all.** A
layout that spares the pinkies reads low.

## Checked against typists

Two public sets of data, both on Qwerty boards. The first was gathered by the author of Engram, one
of the bundled layouts; the choices are the typists'.

- **Comfort**: 4,490 choices of the more comfortable of two letter pairs, over 165 comparisons, all
  typed by the left hand ([typing preferences
  study](https://github.com/binarybottle/typing_preferences_study), as cleaned for its [comfort
  scores](https://github.com/binarybottle/typing_preferences_to_comfort_scores)). The share of
  choices a cost agrees with, a tie counting half.
- **Speed**: the time between the two keys of 398 letter pairs, from the 136 million keystrokes
  data set ([processed here](https://github.com/binarybottle/process_136M_keystrokes)). The rank
  correlation with a cost, after allowing for how common the pair is.

| Cost of a pair | Comfort | Speed |
|---|---|---|
| cyanophage's grid | 67.8% | 0.13 |
| Reach and fingers alone | 65.8% | 0.26 |
| … and presses | 67.1% | 0.25 |
| … and scissors and stretches: this rule | 69.0% | 0.34 |

On comfort the difference from the grid is within the noise (−1.1 to +3.6 points, 95%, drawing the
comparisons again); on speed the rule explains more. Neither set says anything of thumbs, layers,
holds, columnar boards or a layout as a whole.

## Bands

No source rates such a number, so the ruler is LayerBench's own, drawn as the cyanophage-like
Effort's is: the progression of the Doc's SFB bounds (§13.4, carried on as
[sfb-bands.md](sfb-bands.md) says) between *min* up to 71 and *max* above 106,
`71 + 35 × (b − 0.525) / 1.96`, rounded: `71 · 73 · 75 · 77 · 81 · 86 · 94 · 106`. The two ends are
set on the table above, so that the best of the bundled layouts are *min* and Qwerty alone is *max*.

## What it does not know

- **It is a model.** It was checked on pairs of keys, never against a measured effort for a whole
  layout, and LayerBench knows of no such measurement.
- **The finger speeds are an analyzer's, not a measurement's**, and they decide most of the order.
- **Fingers one at a time.** Hands that lean, or roll a key with the next finger, move less than this.
- **Pressing keys at once.** Two fingers have to land together, which costs nothing here, and neither
  does a combo whose own two keys are a scissor. No bundled layout types English with one of those.
- **The return home** is a reading of weights the Doc gives for another use.
- **Boards.** Keys are where the board has them, but every board's keys are taken to be as deep.
