# FSB bands

Research for the ruler of **FSB** (`fsb`, full scissor bigrams), the open question 6 of
[hsb-onehand-layer-taps-bands.md](hsb-onehand-layer-taps-bands.md#open-questions-for-the-owner).
Until this note both rule sets rated `fsb` on `BANDS.scissors` in
`packages/core/src/rules/catalog.ts`, the Keyboard Layouts Doc's §13.4 scissors row,
`0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 · 0.7`. That row is drawn
on keysolve-web's full scissor count (FS), which reproduces the Doc's printed *Scissors* to two
decimals for 11 layouts ([the HSB note](hsb-onehand-layer-taps-bands.md#half-scissors)), and
LayerBench counts full scissors another way. The question: which ruler should `fsb` carry in each
rule set? The options are below, with where Qwerty, Colemak-DH, Romak, Magic Romak and Graphite fall
on each; the owner's choice is under [Decision](#decision).

Every layout figure is the engine's `analyze`, never a re-implementation, on the Library's settings:
English news (`en-general`), the first 100,000 symbols, letters only, case folded, Space not counted.
"The bundled layouts" are the 35 that come with the app. "The population" is the 346 layouts of
keysolve-web's list (HEAD `e4a87b5`) that have exactly thirty distinct keys and no thumb key,
imported onto `3x5+2` as the app's text import imports them, as in the HSB note. keysolve's own FS
figures are its classifier and divisor ported to Python and run on its corpus, the port the HSB note
holds to the Doc's printed Scissors.

## Decision

The owner chose, on 2026-11-29, the two proposals:

- **Layouts Doc set: F1**, the Doc's scissors row carried to `fsb` by place,
  `lower_is_better [0.043, 0.086, 0.153, 0.223, 0.296, 0.355, 0.443]` (`BANDS.fsb`).
- **cyanophage-like set: C2**, its own ruler drawn the same way on the playground's scissors,
  `lower_is_better [0.097, 0.168, 0.29, 0.436, 0.587, 0.696, 0.876]` (`CYANOPHAGE_BANDS.fsb`).

## In short

- **The Doc's ruler reads `fsb` leniently.** At the same place among the population, LayerBench's
  `fsb` reads 0.63 times keysolve's FS (median of the layouts' ratios; 0.36 to 1.08, 10th to 90th
  percentile). The Doc's scissors ruler, read on `fsb`, puts 73 of the 346 layouts in *min* where it
  puts 12 on keysolve's count, and rates the Doc's own eleven layouts 1.4 steps better on average than
  the Doc prints them: one of the eleven lands in its printed category.
- **Layouts Doc set, chosen: F1**, the Doc's ruler carried to `fsb` by place among the population,
  as HSB's was (#224): `lower_is_better [0.043, 0.086, 0.153, 0.223, 0.296, 0.355, 0.443]`. Four of the
  Doc's eleven layouts land in their printed category, the others a step away, 0.3 steps better on
  average.
- **The cyanophage-like set counts other pairs.** Its `fsb` is the playground's *Scissors* (adjacent
  columns, two rows apart, any height, unweighted, a share of keystrokes), which ranks the population
  unlike the Doc's count (Spearman 0.39 against keysolve's FS, 0.36 against the Layouts Doc set's
  `fsb`) and reads about twice the Layouts Doc set's `fsb` at the same place. Cyanophage rates it
  nowhere: its bars have one fixed colour. **Chosen: C2**, its own ruler by the same places,
  `lower_is_better [0.097, 0.168, 0.29, 0.436, 0.587, 0.696, 0.876]`. Sharing the Layouts Doc set's
  ruler, as HSB does, would put 21 of the 35 bundled layouts in red, Romak, Magic Romak and Graphite at
  *very high*.

## Why the Doc's ruler is lenient on `fsb`

The Doc's ruler is keysolve's FS on keysolve's corpus. Three things separate LayerBench's `fsb` from
it, each measured on the population (medians):

| Count | Median | 10th to 90th percentile |
|---|---:|---|
| keysolve FS on its own corpus (the Doc's *Scissors*) | 0.340 | 0.131 to 1.040 |
| keysolve's definition on the English news, by the engine | 0.286 | 0.090 to 0.925 |
| the Doc's definition (§6.2), unweighted, by the engine | 0.284 | 0.095 to 0.945 |
| LayerBench's `fsb` (the Doc's definition, non-adjacent fingers at 0.5) | 0.214 | 0.070 to 0.766 |

- **The text**: keysolve's own definition reads 0.84 times as much on the English news as on its
  corpus, at the median.
- **The definition**: the Doc's (§6.2, the finger that prefers being higher is lower: middle above
  ring above pinky above index) and keysolve's (the lower key on a middle or ring finger, and every
  middle–ring pair, §6.9) read about the same at the median, but not for every layout.
- **The weights**: LayerBench counts a scissor of non-adjacent fingers half (the Doc's §6.5, adjacent
  first), 0.75 of the unweighted count at the median.

The three together make the median ratio of 0.63. Per layout the ratio varies widely, because the
definitions differ on which pairs they count: the rank correlation of `fsb` with keysolve's FS over
the population is 0.86. At the places the Doc's bounds hold among the population, `fsb` reads 0.43,
0.57, 0.61, 0.64, 0.66, 0.65 and 0.63 times each bound.

## Layouts Doc set: the options

| Option | Ruler (`lower_is_better`) | How |
|---|---|---|
| F0 | `0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 · 0.7` | the Doc's §13.4 row, as now |
| F1 | `0.043 · 0.086 · 0.153 · 0.223 · 0.296 · 0.355 · 0.443` | the Doc's row carried to `fsb` by place: the Doc's bounds fall at the 3.4, 14.0, 33.0, 52.4, 67.2, 74.8 and 82.9th percentiles of the population on keysolve's FS, and these are `fsb` at the same percentiles of the same layouts (HSB's method, #224) |
| F2 | `0.063 · 0.094 · 0.157 · 0.22 · 0.283 · 0.346 · 0.44` | the Doc's row times 0.628, the median ratio of `fsb` to keysolve's FS: a change of unit that keeps the Doc's steps |

F1 and F2 differ in the first two bounds: by place the Doc's *min* is the best 3.4% of layouts, which
on `fsb` ends at 0.043, below a uniform scaling's 0.063. Eight categories each, *min* to *very high*,
as the Doc's row has: *min* to *low* green, *mid low* and *mid* amber, *mid high* to *very high* red.

| Layout | `fsb` | The Doc prints | F0, now | F1, by place | F2, scaled |
|---|---:|---|---|---|---|
| Qwerty | 0.884 | | very high | very high | very high |
| Colemak-DH | 0.216 | 0.37, *mid* | low | mid low | mid low |
| Romak | 0.271 | | mid low | mid | mid |
| Magic Romak | 0.056 | | min | very low | min |
| Graphite | 0.129 | 0.19, *low* | very low | low | low |

| | F0, now | F1, by place | F2, scaled |
|---|---|---|---|
| Bundled, *min* to *very high* | 12 · 2 · 11 · 6 · 1 · 0 · 2 · 1 | 4 · 6 · 4 · 9 · 7 · 1 · 1 · 3 | 6 · 5 · 3 · 9 · 7 · 1 · 1 · 3 |
| Bundled green · amber · red | 25 · 7 · 3 | 14 · 16 · 5 | 14 · 16 · 5 |
| Population, *min* to *very high* | 73 · 39 · 89 · 53 · 36 · 13 · 7 · 36 | 12 · 37 · 66 · 66 · 52 · 22 · 32 · 59 | 28 · 35 · 58 · 58 · 45 · 28 · 33 · 61 |

On keysolve's count the Doc's row puts the population at 12 · 37 · 65 · 67 · 51 · 26 · 29 · 59: F1
gives `fsb` those shares, within a few layouts where several layouts share a value.

**A check against the Doc's own ratings.** The eleven layouts whose Scissors keysolve reproduces,
each the Doc's printed value and category beside LayerBench's `fsb` of the same arrangement (keysolve's
list, imported; Graphite the bundled one, the Doc's §10.3 arrangement) on each ruler:

| Layout | The Doc prints | `fsb` | F0 | F1 | F2 |
|---|---|---:|---|---|---|
| APT | 0.54 *mid high* | 0.276 | mid low | mid | mid |
| Colemak | 0.37 *mid* | 0.205 | low | mid low | mid low |
| Colemak DH | 0.37 *mid* | 0.216 | low | mid low | mid low |
| Crest | 0.42 *mid* | 0.253 | mid low | **mid** | **mid** |
| Gallium | 0.27 *mid low* | 0.225 | low | mid | mid |
| Graphite | 0.19 *low* | 0.129 | very low | **low** | **low** |
| Isrt | 0.12 *very low* | 0.044 | min | **very low** | min |
| Mtgap | 0.23 *low* | 0.167 | **low** | mid low | mid low |
| Pine | 0.12 *very low* | 0.037 | min | min | min |
| Semimak JQ | 0.66 *high* | 0.421 | mid | **high** | **high** |
| Sturdy | 0.34 *mid low* | 0.137 | very low | low | low |
| In the printed category | | | 1 of 11 | 4 of 11 | 3 of 11 |
| Steps from it, on average | | | 1.36 better | 0.27 better | 0.36 better |

F0 rates every one of them as well or better than the Doc does, most a step or two. F1 and F2 err
both ways, by a step at most. Isrt's 0.044 sits just past F1's first bound.

## cyanophage-like set: the options

Its `fsb` is the playground's *Scissors* (`keyboard_svg.js` 1492–1498 at `b02780b`, the copy the HSB note read: two keys of one
hand in adjacent columns, two or more rows apart, different fingers), unweighted, as a share of
keystrokes with a space per word ([the cyanophage check](cyanophage-e2e.md)). The playground draws
its scissors as bars of one fixed colour (`#7777bb`, 2101–2102) and rates none. It is not the Doc's
count with another divisor, as HSB is there: it takes pairs the Doc's definition leaves out (a middle
finger's key above a ring finger's) and leaves out pairs it takes (non-adjacent columns). Over the
population it reads a median 0.413, 0.149 to 1.064 from the 10th to the 90th percentile.

| Option | Ruler (`lower_is_better`) | How |
|---|---|---|
| C0 | `0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 · 0.7` | the Doc's row, as now |
| C1 | the Layouts Doc set's (F1: `0.043 … 0.443`) | one ruler for both sets, as HSB, SFS and LSB have |
| C2 | `0.097 · 0.168 · 0.29 · 0.436 · 0.587 · 0.696 · 0.876` | its own, by place: the cyanophage-like `fsb` at the same percentiles of the population as F1 |
| C3 | none | cyanophage rates nothing; the summary shows the number without a badge |

| Layout | cyanophage-like `fsb` | C0, now | C1 (with F1) | C2, by place |
|---|---:|---|---|---|
| Qwerty | 1.373 | very high | very high | very high |
| Colemak-DH | 0.170 | low | mid low | low |
| Romak | 0.646 | high | very high | mid high |
| Magic Romak | 0.690 | high | very high | mid high |
| Graphite | 0.488 | mid high | very high | mid |

| | C0, now | C1 (with F1) | C2, by place |
|---|---|---|---|
| Bundled, *min* to *very high* | 4 · 4 · 4 · 3 · 7 · 6 · 4 · 3 | 1 · 3 · 4 · 3 · 3 · 1 · 7 · 13 | 4 · 4 · 5 · 9 · 6 · 4 · 0 · 3 |
| Bundled green · amber · red | 12 · 10 · 13 | 8 · 6 · 21 | 13 · 15 · 7 |
| Population, *min* to *very high* | 13 · 22 · 64 · 41 · 48 · 33 · 38 · 87 | 1 · 7 · 30 · 45 · 32 · 28 · 43 · 160 | 11 · 38 · 65 · 67 · 51 · 27 · 28 · 59 |

C2 gives the cyanophage-like count the Doc's shares of the population, as F1 gives `fsb`; since the
two counts rank layouts differently, a layout can read *min* in one set and *mid high* in the other
(Dusk: 0.018, *min*, and 0.543, *mid*). C1 follows the owner's choice for HSB (one ruler for both
sets), but there the cyanophage-like number was the Layouts Doc set's times 0.65 on every layout; here
it is another count, about twice as high at the same place.

## Where the bundled layouts fall on the proposals

Layouts Doc set, F1:

| Band | Layouts (`fsb`) |
|---|---|
| min | Ben Vallack Piano 0.000, Dusk 0.018, T-34 0.021, Night 0.030 |
| very low | Magic Romak 0.056, Canary 0.056, Uno 0.066, RSTHD 0.075, Finch 0.076, Focal 0.079 |
| low | Dvorak 0.088, Sunlight 0.095, Graphite 0.129, Sturdy 0.137 |
| mid low | SNTH 0.178, Enthium 0.181, Cem Aksoylar's Colemak-DH 0.192, Nordrassil 0.195, Aptmak 0.196, Bird 0.198, Bird 30 0.202, Colemak 0.205, Colemak-DH 0.216 |
| mid | Gallium 0.225, Recurva 0.229, Magic Sturdy 0.265, Romak 0.271, APTv3 0.276, Hands Down Promethium 0.282, Hands Down Vibranium 0.282 |
| mid high | Nerps 0.339 |
| high | Engram 0.437 |
| very high | Hands Down Gold 0.568, Hands Down Neu 0.628, Qwerty 0.884 |

cyanophage-like set, C2:

| Band | Layouts (cyanophage-like `fsb`) |
|---|---|
| min | Ben Vallack Piano 0.000, Sunlight 0.048, Dvorak 0.073, RSTHD 0.077 |
| very low | APTv3 0.105, Hands Down Promethium 0.110, Enthium 0.113, Uno 0.144 |
| low | Colemak-DH 0.170, Cem Aksoylar's Colemak-DH 0.173, Magic Sturdy 0.203, Colemak 0.243, Aptmak 0.253 |
| mid low | Hands Down Vibranium 0.294, Hands Down Gold 0.301, Engram 0.381, Nordrassil 0.382, Bird 0.397, Bird 30 0.403, Recurva 0.419, Hands Down Neu 0.421, Focal 0.435 |
| mid | Sturdy 0.465, Canary 0.465, Finch 0.486, Graphite 0.488, T-34 0.522, Dusk 0.543 |
| mid high | Night 0.591, SNTH 0.628, Romak 0.646, Magic Romak 0.690 |
| high | none |
| very high | Gallium 0.926, Nerps 1.000, Qwerty 1.373 |

## Open questions for the owner

Both answered under [Decision](#decision).

1. **The Layouts Doc set's FSB ruler**: F0 (the Doc's row, as now), F1 (by place, as HSB) or F2 (the
   Doc's row scaled by 0.628).
2. **The cyanophage-like set's**: C0 (the Doc's row, as now), C1 (the Layouts Doc set's, whichever
   it is), C2 (its own, by place) or C3 (no ruler).

## Limits

- The places rest on keysolve's list as the layouts a value is placed among, as HSB's do; another
  list would move the bounds. keysolve's corpus is not named in its repository; that it counts as the
  Doc's MonkeyRacer rests on the eleven matches.
- The population is imported onto an ortholinear `3x5+2` board with the text import's fingering. The
  playground's scissors depend on columns, so the cyanophage-like numbers of a row-stagger board, and
  the bundled layouts on their own boards, may sit differently against C2.
- One text, English news, as the other rulers are read on.

## Reproducing

Not in the repository; run in the session's scratchpad with
`node --import <root>/node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/loader.mjs`:

- `fsb-measure.mts`: every bundled layout (`typedLayout(compileLayout(layout), settings.without)`)
  and the population (`importTextLayout(rows, '3x5+2')`), `analyze` on
  `analysisRun(forRanking({ ...DEFAULT_SETTINGS, corpus: 'en-general', rules }), text)` for
  `getPreset('layouts_doc')` and `getPreset('cyanophage')`. Three rules added to a copy of the Layouts
  Doc set, never to the presets: `fsb` with `weight: null`; `fsb` with `weight: null` and `params: {
  finger_height_preference: { middle: 3, ring: 3, pinky: 0, index: 0 } }`; and `{ all: [{ same_hand:
  true }, { same_finger: false }, { any_thumb: false }, { is_chord: false }, { row_delta: { abs: 2 } },
  { finger_name_pair: ['middle', 'ring'] }] }` with `weight: null`. The last two added are keysolve's
  full scissor.
- `fsb_derive.py` and `fsb_options.py`: the percentile ranks of the Doc's bounds among keysolve's FS
  (the HSB note's port, `scripts/keysolve_check.py` there), `fsb` at those ranks, and the placements
  above.
