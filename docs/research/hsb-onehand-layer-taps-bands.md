# HSB, Onehand and Layer taps bands

Research for three numbers of the summary strip that have no ruler, or one with no stated
derivation: **HSB** (`hsb`, half scissor bigrams), **Onehand** (`onehand_in`, one-hand inward
3rolls, and its sibling `onehand_out`) and **Layer taps** (`layer_taps_per_100`, until
#224 `1 · 2 · 4 · 6 · 8 · 10 · 15`, LayerBench's own), all in `packages/core/src/rules/catalog.ts`. The
questions: what do the Keyboard Layouts Doc and the analyzers it took its numbers from say about
each, is LayerBench's number theirs, and what ruler should each carry in both rule sets? The
sources are the Doc (3rd edition, read through its `/mobilebasic` view in the browser pane,
2026-11-28), Genkey, keysolve-web, a200, Oxeylyzer and cyanophage's playground, each at the commit
named below. Reddit and Discord are not among the sources. Each section proposes a ruler; the owner's
choices, made on 2026-11-29, are under [Decisions](#decisions), and the open questions they answered
are at the end.

Every layout figure is the engine's `analyze`, never a re-implementation, on the Library's settings:
English news (`en-general`), the first 100,000 symbols, letters only, case folded, Space not counted,
the Layouts Doc rules unless a heading says otherwise. "The bundled layouts" are the 35 that come
with the app. "The population" is the 346 layouts of keysolve-web's list that have exactly thirty
distinct keys and no thumb key, imported as the app's text import imports them (`importTextLayout`
onto `3x5+2`) and analyzed the same way: a wider set of community layouts than the bundled ones, to
see where a number stands. Layer taps were also measured on Portuguese, on the code and Markdown
corpora, and with digits and symbols kept (see [Layer taps](#layer-taps-the-revised-ruler)).

## Decisions

The owner chose, on 2026-11-29 (issue #224):

- **HSB**: the proposal, the Doc's scissors ruler carried to half scissors by place,
  `lower_is_better [2.03, 2.51, 2.90, 3.82, 4.65, 4.98, 5.50]`. The cyanophage-like set keeps the same
  ruler, as it keeps the Layouts Doc set's for SFS, LSB and, until [fsb-bands.md](fsb-bands.md)
  gave it its own, FSB (open questions 3 and 4).
- **Onehand**: rate in + out (O1), a new rule `onehand` shown in the summary as **Onehand**, on
  `higher_is_better [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84]`, read on English news as it is,
  not scaled to the text; `onehand_in` and `onehand_out` stay, unrated (open questions 1 and 2).
- **Layer taps**: the proposal alone (E1), `lower_is_better [1, 1.7, 2.5, 3.5, 4.9, 7.1, 10.3, 15]`;
  Extra keys keeps its ruler (open question 5).
- Left for later: FSB's ruler (open question 6), since decided in [fsb-bands.md](fsb-bands.md).
  The reference set stays keysolve-web's list (open question 7).

## In short

- **HSB.** The Doc defines half scissors (§6.7) and says keysolve gives them (§6.9), but gives **no
  threshold for half scissors** and prints no half scissor figure in any table. The only published
  ruler is keysolve-web's colouring, four cut points that are the quintiles of its own list of
  layouts, painted the same way for every stat whatever its direction: a heat, not a rating.
  Proposed: the Doc's own scissors ruler carried to half scissors by place among layouts, so the
  same share of layouts is *min*, *very low* and so on as the Doc's ruler gives full scissors:
  `{ direction: 'lower_is_better', bounds: [2.03, 2.51, 2.90, 3.82, 4.65, 4.98, 5.50] }`.
- **HSB in the cyanophage-like set** is the Layouts Doc set's number times 0.649 to 0.661 on every
  bundled layout (it divides by keystrokes). On the Doc set's ruler a layout reads up to three steps
  better, none worse; its own ruler, drawn the same way, `[1.33, 1.65, 1.90, 2.51, 3.05, 3.26, 3.57]`, gives
  every bundled layout the same band in both sets. The owner's call.
- **Onehand.** The Doc's *3rolls* (also called onehands, §8.1) are one-hand rolls **in both
  directions together** (§8.10 lists THE, outward, and ING, inward, as Seht Drai's 3rolls), as
  Genkey, keysolve-web, a200 and Oxeylyzer count them. **The Doc gives no threshold for 3rolls**
  (§13.4), but eight of its table cells label a 3roll value with a category, coloured green when
  high. Only one kind of ruler fits all eight: nine equal steps from 0 of 0.850 to 0.867, the way
  §13.4 builds its positive rulers. Proposed, on in + out: `{ direction: 'higher_is_better', bounds:
  [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84] }` (0 to 7.7 in nine steps). LayerBench's
  `onehand_in + onehand_out` is the onehands keysolve's classifier counts on the same text, to the
  third decimal, and Genkey's rule is the same.
  Whether to rate and show in + out, or `onehand_in` alone (no source rates it), is the owner's
  call: options below.
- **Layer taps.** No source rates layer use: the Doc never mentions layers, and none of the analyzers
  models them but one optimizer, which publishes costs and no categories. Proposed: LayerBench's own,
  drawn as Effort's is, *min* up to 1 and *max* above 15 with the Doc's SFB progression at the same
  relative places in between: `{ direction: 'lower_is_better', bounds: [1, 1.7, 2.5, 3.5, 4.9, 7.1,
  10.3, 15] }`. The ruler before #224 was `extra_keystrokes`' bounds times 100 with a 1 put in front.
- **The cyanophage-like set** counts Onehand and Layer taps exactly as the Layouts Doc set does
  (measured: the same numbers for every layout), so they take the same rulers there.
- **A side finding on FSB.** keysolve-web's full scissors reproduce the Doc's *Scissors* figures to
  two decimals for 11 layouts, so the Doc's scissors ruler is drawn on keysolve's count. LayerBench's
  `fsb` counts another way and reads about 0.6 times as much at the same place among layouts, so the
  Doc's ruler rates it more leniently than the Doc would (open question 6).

## What the sources say

### Half scissors

From the [Keyboard Layouts Doc, 3rd edition](https://docs.google.com/document/d/1W0jhfqJI2ueJ2FNseR4YAFpNfsUM-_FlREHbpNGmC2o):

- **§6.7** defines a half scissor bigram: two keys one row apart where the finger that prefers being
  higher is not, the full scissor's rule (§6.2) at half the distance, which makes them "much less
  problematic" than full scissors. §6.8 defines the skipgram form.
- **§6.9** says keysolve gives both the scissor and the half scissor stats, and that keysolve differs
  from the Doc's definition only in counting every ring–middle bigram as a scissor, whichever finger
  is higher.
- **§13.3**: the Doc's *Scissors* stat comes from keysolve, on the MonkeyRacer corpus. **§13.4**'s
  Scissors row is `0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 · 0.7`, and a dash under *very high* and
  *max*.
- **The Doc gives no threshold for half scissors**, and prints no half scissor figure: "HSB" occurs
  only in §6.7 and §6.8, and no table of the Doc (the header row of every table was read) has a half
  scissor column. The Doc's *Scissors* column is the full scissor number alone, as the next
  paragraphs show.

[keysolve-web](https://github.com/grassfedreeve/keysolve-web) (HEAD `e4a87b5`, 2025-03-26), the page
§6.9 and §13.3 link to:

- **Definition.** A half scissor (`HS`) is two keys of one hand one row apart where the key on the
  lower row is typed by a middle or a ring finger (`js/classify.mjs` 83–96, and the README's "HS
  (Half-Scissor)"); a full scissor (`FS`) the same two rows apart (98–111). No weights. Next to the
  Doc's rule it counts a ring finger below the middle one, the difference §6.9 names, and leaves out
  a pinky below the index, which the Doc counts (§6.2: the pinky prefers being higher than the
  index) and §6.9 does not mention.
- **Divisor.** Each stat is a share of every n-gram of its corpus, those with a character the layout
  has no key for included (`js/stats.mjs` 45–51). The corpus has no spaces, and has capitals and
  digits: 96.3% of its bigrams and 95.3% of its trigrams are typable by a 30-key layout of letters and
  `,.;'/`.
- **Its ruler.** `percentiles.json` (added 2023-02-14, commit `3553734`) holds four cut points per
  stat; HSB's are `3.219 · 4.001 · 5.193 · 6.894` %, FSB's `0.164 · 0.269 · 0.393 · 0.617`, ONE's
  (onehands) `1.992 · 2.327 · 2.698 · 3.184`. `js/main.js` 51–63 gives a cell one of four background
  colours by the highest cut its value exceeds, none at or below the first, the same way for every
  stat, alternation and rolls included: a heat by value with no good or bad end. The file does not
  say what the cuts are. Run with keysolve's own classifier on the 461 layouts its list holds today,
  they fall at the 19.3, 39.9, 61.8 and 81.1th percentiles for HSB, 20.0, 41.9, 65.5 and 82.6 for FSB
  and 24.1, 43.2, 62.0 and 80.5 for ONE: the quintiles of its own collection, give or take what the
  list has gained since the file was written (an inference from those ranks).

**keysolve-web's FS is the Doc's Scissors.** keysolve's classifier on its own corpus (a port of
`classify.mjs` and `stats.mjs`, `scripts/keysolve_check.py` in the appendix) reproduces the Doc's
printed scissors to two decimals for 11 layouts, the arrangement in keysolve's list or, for Graphite,
the one the Doc prints (§10.3):

| Layout | Doc's Scissors | keysolve-web FS | keysolve-web HS |
|---|---:|---:|---:|
| APT | 0.54 | 0.538 | 5.781 |
| Colemak | 0.37 | 0.367 | 6.072 |
| Colemak DH | 0.37 | 0.367 | 5.931 |
| Crest | 0.42 | 0.422 | 3.169 |
| Gallium | 0.27 | 0.265 | 2.983 |
| Graphite | 0.19 | 0.189 | 2.734 |
| Isrt | 0.12 | 0.116 | 4.130 |
| Mtgap | 0.23 | 0.229 | 5.437 |
| Pine | 0.12 | 0.120 | 2.832 |
| Semimak JQ | 0.66 | 0.664 | 3.759 |
| Sturdy | 0.34 | 0.340 | 2.838 |

Five others do not match (Canary 0.08 against 0.449, Flow 0.45 against 0.238, Megamak 0.09 against
0.460, Snug 0.12 against 0.273, and Noctum 0.26 against 0.229 even with the arrangement §13.2 prints);
other versions of those layouts, or a change in keysolve since, which this note does not resolve. The
repository does not name its corpus; that it counts as the Doc's MonkeyRacer does is an inference from
the eleven matches.

The others: Genkey has no scissor stat at all (`layout.go`, `output.go`). a200 has none. Oxeylyzer
prints one *Scissors* (`oxeylyzer-repl/src/display.rs` 116) and no half scissors. cyanophage's
playground counts scissors, pinky/ring scissors and row skips (`keyboard_svg.js` 1492–1511), no half
scissors, and rates none of them.

### One-hand rolls

From the Doc:

- **§8.1** defines the 3roll, "also called onehand", as a one-handed trigram whose keys all go the
  same way; its example, Qwerty WER, and §17.1's, SDF, are inward, but the definition names no
  direction, and **§8.10** lists Seht Drai's 3rolls as THE, WHE, PLE … on the left hand and ING, AND,
  ION … on the right: THE runs index, middle, ring (outward) and ING pinky, middle, index (inward). So
  the Doc's 3rolls are both directions together. §8.2 adds 2rolls and 3rolls into total rolling.
- **§13.3** names the analyzer of every stat of the §13.2 table, and 3rolls are not among them;
  **§13.4 gives no threshold for 3rolls**, and builds its positive rulers (alternation, rolls, in:out roll) by splitting the range
  seen into nine equal parts, the most extreme values left out. Each of the three printed rows is
  equal steps to within its printed decimal (about 2.89, 1.84 and 0.45).
- **§17.1**: "Most layouts have between 2 and 4 percent 3rolls"; the 3roll layouts of §17.2 reach about
  10.
- **§17.2** notes that Ints has many inward 3rolls, which its in:out roll does not show because that
  stat counts 2rolls alone, and lists them. The Doc looks at inward 3rolls there, but rates only the
  total.
- **§16.4.2–16.4.3** print a200's *Onehands* for APT and Canary with each thumb on space (2.94 and
  4.84, 2.74 and 5.71): one number per layout and thumb.

Three of the Doc's tables have a 3roll column, each cell a category and a value, the category's text
coloured as §13.2 describes (read from the cells' colours in `/mobilebasic`: green `#2ecc71`, amber
`#ffc000`, red `#ff0000`):

| Layout | Section | 3rolls | Category printed | Colour |
|---|---|---:|---|---|
| Hands Down (the original, not a bundled one) | §18.2.5 | 0.7 | Minimal | red |
| Poqtea | §8.2 | 1.2 | Very low | red |
| Graphite | §8.2 | 2.6 | Mid low | amber |
| Rolly | §8.2 | 3.5 | Mid | amber |
| Inrolly | §8.2 | 3.8 | Mid | amber |
| Ints | §17.2 | 6.8 | Very high | green |
| Snorkle | §17.2 | 9.8 | Max | green |
| Seht Drai | §8.2 and §17.2 | 10.6 | Maximal (§8.2), Max (§17.2) | green |

So 3rolls are rated as a positive stat, green when high, as alternation and rolls are. *Minimal* and
*Maximal* are §8.2's and §18.2.5's words for *min* and *max* (§8.2 uses them for alternation and rolls
too, on values §13.4 puts there). §8.2's table is the less reliable of the three: 3 of its 10
alternation and roll cells disagree with §13.4's bounds (Graphite's alternation 40.2 is *Very high*
where §13.4 makes it *high*, Inrolly's 26.7 *Low* where §13.4 makes it *very low*, Rolly's rolls 49
*High* where §13.4 makes them *very high*), so its labels may predate §13.4. Its 3roll labels fit the
same ruler as §17.2's and §18.2.5's anyway (below).

The analyzers:

- **Genkey** ([semilin/genkey](https://github.com/semilin/genkey), HEAD `f1f4173`, 2024-07-03).
  `FastTrigrams` (`layout.go` 491–563) counts every trigram whose three characters are on the layout
  (511), and one on one hand, with no same-finger pair (513, 518) and both steps the same way by finger
  order (522), as *Onehands* (523), inward or outward alike. `output.go` 61 prints it. The generator
  rewards it as it rewards rolls and alternates (`generate.go` 55, weight × (100 − share)), with a
  default weight of 0 (`config.toml` 76). Its valid characters are letters and punctuation, no space,
  and an invalid character breaks the trigrams, so words are apart.
- **keysolve-web**: `ONE` is one hand, fingers strictly in order either way (`js/classify.mjs` 36–47,
  134–139; README "ONE (Onehand)", with `asd`, `sdf` and `fds` as examples). Its cut points are above.
- **a200** ([Apsu/200-analyzer](https://github.com/Apsu/200-analyzer), which the Doc links in §13.3):
  `oneh-in` and `oneh-out` (`src/analyzer.py` 62–75), `onehand` their sum (217) and `oneh-rt` their
  ratio (225–226); it prints all four (`src/main.py` 248–257), coloured by the share of the loaded
  layouts a value exceeds (`src/main.py` 26–59: above 90% and 70%, below 30% and 10%), the same for
  every stat: a rank, with no direction.
- **Oxeylyzer** ([O-X-E-Y/oxeylyzer](https://github.com/O-X-E-Y/oxeylyzer), HEAD `5a85ca0`): one
  *Onehands* (`oxeylyzer-repl/src/display.rs` 136), one hand, no same-finger pair, not a redirect
  (`oxeylyzer-core/src/trigram_patterns.rs` 173–190); numbers only.
- **cyanophage's playground** (`keyboard_svg.js`, repository HEAD `b02780b`, 2026-06-12): "roll in"
  and "roll out" are one-hand rolls of three keys, kept apart (1562–1585, described at 2175–2176),
  each a page of trigram bars of one fixed colour. No rating.

### Layer taps

- **The Doc has no layers.** Neither "layer", "one-shot" nor "sticky" occurs in it; its thumb keys
  are letters (ch. 12).
- Genkey, keysolve-web, a200, Oxeylyzer and the playground model no layers.
- [keyboard_layout_optimizer](https://github.com/dariogoetz/keyboard_layout_optimizer) models higher
  layers by adding the modifier presses, held, one-shot or long-pressed, to the n-grams (README, lines
  25–27 and 234–236) and scores them as costs; it publishes no categories or thresholds.
- So no source rates layer use, and any ruler for it is LayerBench's own.

## Is LayerBench's number theirs?

### Onehand

`onehand_in + onehand_out` measures eligible trigrams that stay on one hand and move
in the same direction at both steps by finger rank (`pairDirection`, `rules/attrs.ts`).
The calibration below predates #559, which includes direct thumb letters and optional
spaces. With Space off on a layout whose thumbs type only
space that is Genkey's and keysolve's onehands, and the numbers agree. keysolve's classifier, run on
the same text the engine typed (the first 100,000 letters of the English sample, words apart):

| Layout | keysolve ONE on the English news | LayerBench in + out | Doc (§8.2) | keysolve ONE on its own corpus |
|---|---:|---:|---:|---:|
| Graphite | 1.317 | 1.319 | 2.6 | 2.277 (2.444 of the trigrams it types) |
| Qwerty | 2.854 | 2.853 | | 2.270 |
| Colemak | 2.581 | 2.581 | | 2.447 |

So the number is the Doc's 3rolls; the text is not. Graphite reads 2.6 in the Doc, about 2.4 on
keysolve's text and 1.32 on English news. Over the population, LayerBench's in + out on news is a
median 0.88 times keysolve's ONE on its corpus, but anywhere from 0.53 to 1.14 (10th to 90th
percentile), so the text does not scale every layout alike. Graphite's YOU is a 3roll (§10.3), and
§13.3 says the Doc's text over-represents the most frequent English words, which makes Y more common:
a likely reason for Graphite's gap, not one measured here.

### HSB

LayerBench's `hsb` is the Doc's definition with LayerBench's weights (1 for adjacent fingers, 0.5
for others) as a share of the text's bigrams; keysolve's is its own definition, unweighted, as a share
of all its corpus's bigrams. Counted the keysolve way by the engine (two rules added to a copy of the
set: `finger_height_preference` with middle and ring both above index and pinky, plus every
middle–ring pair one row apart; appendix), the population on English news reads a median 1.05 times
what keysolve reads on its corpus (0.93 to 1.16): keysolve's cut points are on LayerBench's scale only
for that count. LayerBench's own `hsb` reads about three quarters of it (population medians 3.68
against 4.99): Qwerty 4.75 against 7.97, Colemak-DH 5.30 against 6.41, Graphite 2.24 against 2.74.

### FSB, for comparison

The same arrangements as the Doc's, Layouts Doc set: Colemak 0.205 (Doc 0.37), Colemak-DH 0.216 (Doc
0.37), Graphite 0.129 (Doc 0.19). keysolve's count on the English news gives 0.272, 0.283 and 0.244:
the text and the definition both move the number, and not the same way for every layout. Over the
population the Doc's scissors ruler puts 12 · 37 · 65 · 67 · 51 · 26 · 29 · 59 layouts in *min* to
*very high* on keysolve's count, and 73 · 39 · 89 · 53 · 36 · 13 · 7 · 36 on LayerBench's `fsb`. At
the places the Doc's bounds hold among those layouts, LayerBench's `fsb` reads `0.043 · 0.086 · 0.153
· 0.223 · 0.296 · 0.355 · 0.443`, about 0.6 times the Doc's. The bundled layouts' `fsb` runs from 0
(Ben Vallack Piano) to 0.884 (Qwerty), median 0.195 (Colemak-DH 0.216, Romak 0.271, Magic Romak
0.056); under the cyanophage-like set, the playground's scissors, from 0 to 1.373, median 0.397.

## HSB: the proposed ruler

### Layouts Doc set

The Doc has a ruler for full scissors and none for half scissors, and §6.9 points to keysolve for
both. The proposal keeps the Doc's judgement of how strict to be with scissors and carries it to half
scissors by place among layouts:

1. The Doc's scissors bounds, `0.1 · 0.15 · 0.25 · 0.35 · 0.45 · 0.55 · 0.7`, are keysolve's full
   scissor count on the Doc's text (§13.3, and the eleven matches above).
2. On the population, counted that way on keysolve's text, they fall at the 3.4, 14.0, 33.0, 52.4,
   67.2, 74.8 and 82.9th percentiles.
3. LayerBench's `hsb` of the same 346 layouts, on the Library's settings, at those percentiles:
   `2.030 · 2.514 · 2.895 · 3.821 · 4.645 · 4.976 · 5.499`.

```ts
hsb: { direction: 'lower_is_better', bounds: [2.03, 2.51, 2.90, 3.82, 4.65, 4.98, 5.50] },
```

Seven bounds and eight categories, *min* to *very high*, as the scissors ruler has (its rows name
values past 0.7 *very high*, and none *max*). Coloured by place as every eight-step ruler is: *min*
to *low* green, *mid low* and *mid* amber, *mid high* to *very high* red. The population falls 12 · 37
· 66 · 66 · 53 · 25 · 28 · 59 from *min* to *very high*, by construction the shares the Doc's
scissors ruler gives full scissors. The steps are uneven (0.48, 0.39, 0.92, 0.83, 0.33, 0.52) because
they follow where the population's layouts happen to lie. The bundled layouts:

| Band | Layouts (HSB) |
|---|---|
| min | Finch 1.42, Dusk 1.59, SNTH 1.61, Uno 1.78, Bird 2.00 |
| very low | Nordrassil 2.10, Canary 2.21, Bird 30 2.21, Graphite 2.24, Nerps 2.29, Engram 2.34, Recurva 2.38 |
| low | T-34 2.57, Night 2.63, Gallium 2.64, Sturdy 2.86 |
| mid low | Magic Sturdy 3.08, Sunlight 3.30, Hands Down Neu 3.44, Enthium 3.49, Focal 3.63 |
| mid | Hands Down Vibranium 3.90, Hands Down Promethium 3.93, Hands Down Gold 4.43, RSTHD 4.47, Dvorak 4.58 |
| mid high | Qwerty 4.75, Cem Aksoylar's Colemak-DH 4.82, APTv3 4.88, Aptmak 4.92, Magic Romak 4.92 |
| high | Ben Vallack Piano 5.24, Romak 5.26, Colemak-DH 5.30, Colemak 5.41 |
| very high | none |

16 green, 10 amber, 9 red. The bundled layouts run from 1.42 to 5.41, quartiles 2.27, 3.30 and 4.66.

**Alternatives.**

- **keysolve's own colours, in LayerBench's unit.** The 20th, 40th, 60th and 80th percentiles of the
  population's `hsb`: `2.64 · 3.23 · 4.27 · 5.35`. It follows the only published HSB ruler step for
  step, but that ruler has five classes and no names; the default names would call the worst fifth
  *mid*, so it would need its own labels (`labels`, as hand balance has). The bundled layouts: 14 in
  the first fifth, 3, 6, 11, and Colemak alone in the last.
- **Nine equal shares of the population**, its k/9 percentiles: `2.40 · 2.68 · 2.90 · 3.44 · 3.96 · 4.61
  · 5.21 · 5.92`. Nine named steps, but a ruler of LayerBench's making with nothing of the Doc's in it.

Both alternatives, like the proposal, rest on keysolve's list as the set of layouts a value is
placed among; another list would move them.

### cyanophage-like set

The cyanophage-like set divides every pair rule by keystrokes with a space per word, so its `hsb` is
the Layouts Doc set's times a near constant: 0.649 to 0.661 on the bundled layouts (lower where a
layout cannot type `'` and `-`, which count as keystrokes) and 0.641 to 0.660 on the population. Its
definition is otherwise the Doc's; the playground has no half scissors. Two choices:

- **The Layouts Doc set's ruler**, as `fsb` keeps it there. Every layout reads a third lower, up to
  three steps better (the five at *min* stay there): 16 bundled layouts *min*, 5 *very low*, 2 *low*, 12 *mid low* (Qwerty, Colemak-DH,
  Romak and Magic Romak among them), none past it; the population 128 · 53 · 38 · 84 · 20 · 4 · 8 · 11.
- **Its own**, the same derivation on its own numbers: `[1.33, 1.65, 1.90, 2.51, 3.05, 3.26, 3.57]`,
  the Doc set's ruler times 0.656 within 0.04. Every bundled layout gets the band it gets in the Doc
  set (Qwerty 3.08 *mid high*, Colemak-DH 3.44 and Romak 3.48 *high*, Magic Romak 3.26 *mid high*), and
  the population 13 · 36 · 65 · 67 · 51 · 26 · 28 · 60.

This is the SFB question again: the cyanophage-like set has its own SFB ruler because cyanophage
draws one; for half scissors he draws nothing, so its own ruler would be a change of unit only.

## Onehand: the proposed ruler

### Which ruler the Doc's rows allow

Take a ruler as §13.4 builds its positive ones: the range from a bottom `lo` to a top split into nine
equal steps `s`, each cell the upper bound of its category. A grid search over `lo` and `s`
(`scripts/onehand_fit.py`) finds that all eight labelled cells land in their printed category only
for `lo` from 0 to 0.075 and `s` from 0.841 to 0.867; with `lo` 0, `s` from 0.850 to 0.867, so the
range's top from 7.65 to 7.80. The rows of §17.2 and §18.2.5 alone, the tables that agree with §13.4,
allow, with `lo` 0, `s` from 0.85 to 0.97; §8.2's rows narrow it. The proposal is 0 to 7.7 in nine steps, 0.856
each:

```ts
onehand: { direction: 'higher_is_better', bounds: [0.86, 1.71, 2.57, 3.42, 4.28, 5.13, 5.99, 6.84] },
```

Eight bounds and nine categories, *max* above 6.84: the Doc's *Max* rows (9.8, 10.6) lie past the
range's top, among the extremes §13.4 says it leaves out, so a ninth bound at 7.7 would only make a
second *max*, as alternation's ninth makes (`BANDS.alt`); adding it is a choice of form. Every one of
the Doc's eight cells lands in its printed category (0.7 *min*, 1.2 *very low*, 2.6 *mid low*, 3.5 and
3.8 *mid*, 6.8 *very high*, 9.8 and 10.6 *max*), and §17.1's "2 and 4 percent" is *low* to *mid*,
red to amber, as the Doc colours Poqtea's 1.2 and Graphite's 2.6. It is an inference: the Doc prints
no bound, and another kind of ruler (unequal steps) could fit the same eight cells.

### On which number

The Doc's number is in + out together. Before #224 LayerBench showed `onehand_in` alone as
**Onehand** (`SUMMARY_IDS` in `apps/web/src/components/Metrics.tsx`, `SHORT_LABELS` in `format.ts`), a
name every other analyzer gives the total. Inward 3rolls are about half of the total (population median 0.51,
10th to 90th percentile 0.24 to 0.74), but not on every layout: Nordrassil's are 0.93 of it, SNTH's
0.25. The options:

| Option | What is rated | Ruler | Source |
|---|---|---|---|
| O1 | A rule for in + out (`{ any: [inward, outward] }`, one-hand and finger presses as now), shown in the summary as **Onehand**; `onehand_in` and `onehand_out` stay, unrated, as its parts | the proposal above | the Doc's rows, Genkey, keysolve, a200, Oxeylyzer all count the total |
| O2 | `onehand_in` alone, as the summary shows now | the proposal halved, `0.43 · 0.86 · 1.28 · 1.71 · 2.14 · 2.57 · 2.99 · 3.42` | none: no source rates inward 3rolls alone; the halving rests on the population's median share |
| O3 | `onehand_in` and `onehand_out`, each | the halved ruler on both | none, as O2; a200 and the playground show the two apart, unrated |
| O4 | nothing | no badge on Onehand | the Doc's §13.4, which rates no 3rolls |

Where the bundled layouts fall (the two numbers are the same under both rule sets):

| Band | O1, in + out | O2, inward alone |
|---|---|---|
| min | Dvorak 0.68, Sunlight 0.84 | Focal 0.19, Dvorak 0.30, SNTH 0.34, Nerps 0.34, Bird 30 0.39, Bird 0.41 |
| very low | 16, from Hands Down Neu 0.89 to Hands Down Promethium 1.55, Graphite 1.32 among them | 7, Night 0.44 to Hands Down Neu 0.81 |
| low | Recurva 1.71, Romak 1.72, Engram 1.86, Magic Romak 1.90, Aptmak 1.96, RSTHD 1.96, Canary 1.96, Sturdy 2.06, Finch 2.15, Uno 2.31, APTv3 2.48 | 8, Enthium 0.86 to Canary 1.16, Romak 1.01 and Magic Romak 1.14 among them |
| mid low | Cem Aksoylar's Colemak-DH 2.57, Colemak 2.58, Colemak-DH 2.58, Ben Vallack Piano 2.84, Qwerty 2.85, T-34 3.32 | 11, Sturdy 1.31 to Colemak 1.64, Qwerty 1.37 and Colemak-DH 1.64 among them |
| mid | none | APTv3 1.89, Ben Vallack Piano 1.85 |
| mid high | none | T-34 2.49 |

On O1, 29 bundled layouts are red and 6 amber; the population 17 · 132 · 113 · 43 · 15 · 9 · 11 · 0 · 6
from *min* to *max*, 262 red, 67 amber and 17 green. That is the Doc's ruler read on English news,
where most layouts make fewer 3rolls than on the Doc's text (Graphite above); scaling the ruler by
the median 0.88 moves six bundled layouts up a step, two of them out of red (27 red, 8 amber), since
the text does not scale every layout alike. Colemak-DH (2.581) and Cem Aksoylar's Colemak-DH (2.574) sit just above the 2.57 bound,
Romak (1.721) just above 1.71: a little more text could move them a step.

**Direction.** The Doc colours 3rolls green when high, and Genkey rewards them as it does rolls; the
Doc also says the layouts that make most of them give up alternation (§8.2, §17.2), as rolls do. No
source treats them as a cost.

### cyanophage-like set

The trigram rules are not among the pair rules the cyanophage-like set divides by keystrokes, and
both sets read them on the fingers' presses, so `onehand_in` and `onehand_out` are the same number in
both sets for every bundled and population layout (measured). Whatever ruler is chosen serves both.
The playground's own "roll in" and "roll out" count a letter on a thumb with its hand, which these do
not (`docs/METRICS.md`, *Thumbs*), and it rates neither.

## Layer taps: the revised ruler

### What is counted, and on which texts

`layer_taps_per_100` is the taps on one-shot, toggle and switch layer keys per 100 symbols typed
(`evalStat` in `rules/engine.ts`, `layer_taps / symbols × 100`); a held layer, an auto-layer key, a
combo and a macro are not taps (`docs/METRICS.md`, *Layers*). A tap types nothing, so each is one
press of `extra_keystrokes`, which is presses per symbol minus one over the same symbols: taps / 100
is a part of it.

Of the 35 bundled layouts only four tap a layer at all, on any text: Romak (its one-shot Alpha 2),
Magic Romak, Ben Vallack Piano and, on Portuguese, T-34. The others hold their layers, or have none:

| Text (text class) | Off-base share | Romak | Magic Romak | T-34 | Ben Vallack Piano |
|---|---:|---:|---:|---:|---:|
| English news (letters), the Library's | 0.68 | 0.51 | 5.62 | 0.003 | 16.57 |
| English news (letters, digits, symbols) | 2.54 | 0.49 | 5.52 | 0.003 | 16.17 |
| Portuguese news (letters) | 3.62 | 3.73 | 5.31 | 3.01 | 15.50 |
| Portuguese news (letters, digits, symbols) | 5.42 | 3.66 | 5.22 | 2.96 | 15.13 |
| Markdown, AI agents | 7.47 | 0.52 | 4.89 | 0 | 15.21 |
| Code, C family | 16.79 | 1.94 | 6.13 | 0 | 16.84 |
| Code, Python family | 18.05 | 3.06 | 7.27 | 0 | 18.12 |

The *off-base share* is the share of the text's symbols Qwerty and Colemak-DH, 30 keys and no layer,
cannot type: what a layout typing everything past its thirty keys with one tap each would tap per 100
symbols. Magic Romak and Ben Vallack Piano tap about as much on every text (Ben Vallack Piano types
letters through a one-shot layer, so it taps on English letters too); Romak taps for Portuguese
accents and code. The bundled set gives no spread to draw a ruler from: three or four layouts, the
others at 0. For scale, a Shift press for each capital of the English news is about 3.9 presses per
100 symbols (`extra_keystrokes` with Shift modelled minus without, Romak and Hands Down Gold alike).

### The proposal

LayerBench's own, drawn as Effort's is: *min* up to 1 and *max* above 15, and between them the Doc's
SFB progression (`0.525 · 0.625 · 0.735 · 0.875 · 1.075 · 1.375 · 1.825 · 2.485`) at the same relative
places, `1 + 14 × (b − 0.525) / 1.96`: `1 · 1.714 · 2.500 · 3.500 · 4.929 · 7.071 · 10.286 · 15`, steps
of 0.7 · 0.8 · 1.0 · 1.4 · 2.1 · 3.2 · 4.7, each larger than the one before, narrow where a few taps
differ and wide where only heavy tapping is.

```ts
layer_taps_per_100: {
  direction: 'lower_is_better',
  bounds: [1, 1.7, 2.5, 3.5, 4.9, 7.1, 10.3, 15],
},
```

The ends: *min* up to 1, the current first bound, takes a layout that taps no more than English prose
typed on thirty keys needs (0.68); *max* above 15, the current last bound and `extra_keystrokes`' last
(0.15 a symbol), is past every tap a layout makes on every text but code, whose off-base share (16.8
to 18.1) is *max*. In between, Portuguese accents by taps (3.6) and a Shift's worth of taps (3.9) are
*mid*, Markdown's punctuation by taps (7.5) *high*. Nine steps, coloured by thirds as Effort's. In
brackets, *before*: the band on the ruler before #224.

| Text | Romak | Magic Romak | T-34 | Ben Vallack Piano |
|---|---|---|---|---|
| English news, the Library's | min (before: min) | mid high (before: mid low) | min | max (before: very high) |
| Portuguese news | mid (before: low) | mid high (before: mid low) | mid low (before: low) | max (before: very high) |
| Markdown | min | mid | min | max |
| Code, C family | low (before: very low) | mid high (before: mid) | min | max |
| Code, Python family | mid low (before: low) | high (before: mid) | min | max |

The ruler before #224 had eight categories, so its *mid high* was already red; on the proposal Magic Romak
stays amber (*mid low* to *mid high*), Romak's Portuguese goes from green to amber, Ben Vallack Piano
stays red.

### How it relates to extra keystrokes

The layer taps ruler before #224 was `extra_keystrokes`' (`0.02 · 0.04 · 0.06 · 0.08 · 0.10 · 0.15`, a
symbol) times 100 with a 1 put in front, so a layout whose only extra presses are taps reads a step
worse on Layer taps than on Extra keys. Where taps are nearly all of a layout's extra presses (Magic
Romak 5.62 taps and 0.058 extra on the English news, Ben Vallack Piano 16.57 and 0.169), the two
cards rate the same presses. Three ways:

- **E1**: revise Layer taps alone. Magic Romak then reads *mid high* on Layer taps and *low* on Extra
  keys for the same presses.
- **E2**: give `extra_keystrokes` the same ruler, a symbol: `0.01 · 0.017 · 0.025 · 0.035 · 0.049 ·
  0.071 · 0.103 · 0.15`. The two then agree wherever taps are the extra presses. Extra keys also count
  holds and Shift, so on code every layout with a held symbol layer reads high: Hands Down Gold 0.083
  *high*, RSTHD 0.109 and Romak 0.117 *very high*, Magic Romak 0.160 *max* (on Extra keys' own ruler, which stays: *mid*, *mid high*,
  *mid high* and *high*).
- **L-B**, instead of the proposal: Layer taps takes `extra_keystrokes`' ruler times 100, `2 · 4 · 6 ·
  8 · 10 · 15`, seven categories. The two cards agree with nothing else changed; Magic Romak reads
  *low* on both, Ben Vallack Piano *high* (the last, red); the derivation is no better than
  `extra_keystrokes`' own, which states none.

Taps measure a choice, tapping a layer rather than holding it, which Extra keys counts either way: a
layout that holds its symbol layer taps nothing on code (Hands Down Gold 0 taps, 0.083 extra keys).

### cyanophage-like set

Layer taps and Extra keys are counts of the typing, not of pairs, and read the same under both sets
(measured on English, Portuguese and C-family code): the same ruler serves both.

## Open questions for the owner

1. **Onehand: which number, and where.** O1 (rate in + out as the Doc's 3rolls, shown as Onehand; the
   in and out cards stay as parts), O2 (rate `onehand_in` on a halved ruler no source gives), O3 (both
   halves rated), or O4 (no badge). O1 matches every source and changes what the summary shows; O2
   keeps the summary and invents the ruler.
2. **Onehand on English news reads red.** On the Doc's ruler 29 of 35 bundled layouts are red and none
   green, because news text makes fewer 3rolls than the Doc's. Accept it (as alternation and rolls
   take the Doc's bounds on news), scale the ruler to the text (by 0.88, which moves six layouts a
   step and two out of red), or give Onehand no colour, only a name.
3. **HSB's ruler.** The proposal (the Doc's scissors ruler by place, eight steps), keysolve's own
   quintiles (five steps, needs its own labels), or nine equal shares of the population. All three
   rest on keysolve's list as the layouts a value is placed among.
4. **HSB in the cyanophage-like set.** The Doc set's ruler (a layout up to three steps better than in
   the Doc set, as for FSB) or its own (`[1.33 … 3.57]`, the same band in both sets).
5. **Layer taps and extra keystrokes.** The proposal alone (E1), the proposal with `extra_keystrokes`
   on the same ruler (E2), or `extra_keystrokes`' ruler times 100 for Layer taps (L-B).
6. **FSB, outside this note's scope.** The Doc's scissors ruler was drawn on keysolve's count, which
   LayerBench's `fsb` reads about 0.6 times as high at the same place among layouts; whether to redraw
   FSB's ruler the way HSB's is proposed here (on the population, at the Doc's places) is a separate
   decision.
7. **The reference set.** HSB's ruler, and the checks above, place values among keysolve-web's 346
   thirty-key layouts. The bundled 35 are too few and too alike to draw on; another collection, such as
   cmini's, would give other bounds.

## Limits

- The Doc's 3roll ruler is inferred from eight labelled cells, three of them in a table (§8.2) whose
  other labels partly disagree with §13.4. An equal-step ruler is the Doc's method for positive stats,
  not something it says of 3rolls.
- keysolve-web's corpus is not named in its repository; that it counts as the Doc's MonkeyRacer rests
  on the eleven scissors matches. The cut points in `percentiles.json` date from 2023-02-14 and its
  list has grown since, so their percentile ranks are approximate.
- The HSB ruler follows the population's quantiles, so its steps are uneven, and a different reference
  set or text would move them. It is built on one text, English news, as the other rulers are read on
  it.
- The population was imported onto an ortholinear 3x5+2 board with the text import's fingering; a
  layout's author may finger it otherwise, and the bundled layouts are on their own boards.
- keysolve's numbers in this note come from a port of its classifier and divisor (`classify.mjs`,
  `stats.mjs`), held to its own file: its cut points fall at its layouts' quintiles, and its FS gives
  the Doc's scissors. LayerBench's numbers all come from the engine.

## Appendix

### Reproducing

The scripts were run in the session's temporary directory and are not in the repository:

- `/tmp/claude-501/scripts/bands-measure.mts`: every bundled layout, `analyze(typedLayout(compileLayout(layout), []), stream, options)` with
  `analysisRun(forRanking({ ...DEFAULT_SETTINGS, corpus, textClass, caseMode, rules }), text)`, for
  `getPreset('layouts_doc')` and `getPreset('cyanophage')`; texts `en-general` and `pt-br-general`
  (`letters` and `letters+digits+symbols`), `code-c-family`, `code-python-family` and
  `en-markdown-agents` (`letters+digits+symbols`), and `en-general` with `caseMode: 'model'`. Run
  with `node --import <root>/node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/loader.mjs`.
- `/tmp/claude-501/scripts/population-measure.mts`: keysolve-web's 30-key layouts through
  `importTextLayout(rows, '3x5+2')` and the same `analyze` on the Library's settings.
- Three rules added to a copy of the Layouts Doc set for the comparisons, never to the presets:
  `hsb` with `weight: null` (unweighted); `hsb` with `weight: null` and `params: {
  finger_height_preference: { middle: 3, ring: 3, pinky: 0, index: 0 } }`; and `{ all: [{ same_hand:
  true }, { same_finger: false }, { any_thumb: false }, { is_chord: false }, { row_delta: { abs: 1 } },
  { finger_name_pair: ['middle', 'ring'] }] }` with `weight: null`. The last two added are keysolve's
  half scissor.
- `/tmp/claude-501/scripts/keysolve_check.py` (with `pop_stats.py`, `ks_vs_doc.py`, `news_one.py`,
  `news_fs.py`, `derive.py`, `onehand_fit.py`, `place.py`): the keysolve port, run on keysolve-web's
  `js/layouts.mjs`, `corpora/bigrams.json`, `corpora/trigrams.json` and `percentiles.json` at
  `e4a87b5`; the percentile ranks, the bounds and the placements above.

### The population (346 layouts, English news, the Library's settings)

| Number | 10th | 20th | 30th | 40th | 50th | 60th | 70th | 80th | 90th percentile |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `hsb`, Layouts Doc set | 2.355 | 2.638 | 2.847 | 3.226 | 3.682 | 4.267 | 4.828 | 5.347 | 5.960 |
| `hsb`, cyanophage-like | 1.545 | 1.731 | 1.868 | 2.100 | 2.416 | 2.770 | 3.150 | 3.486 | 3.907 |
| keysolve's half scissor, by the engine | 3.129 | 3.483 | 3.887 | 4.327 | 4.985 | 5.623 | 6.248 | 7.232 | 8.877 |
| `fsb`, Layouts Doc set | 0.070 | 0.098 | 0.137 | 0.179 | 0.214 | 0.264 | 0.312 | 0.414 | 0.766 |
| `onehand_in` | 0.274 | 0.435 | 0.581 | 0.821 | 1.040 | 1.303 | 1.459 | 1.695 | 1.899 |
| `onehand_out` | 0.478 | 0.605 | 0.736 | 0.827 | 0.914 | 0.982 | 1.074 | 1.262 | 1.649 |
| in + out | 1.061 | 1.244 | 1.390 | 1.649 | 1.917 | 2.169 | 2.384 | 2.709 | 3.670 |
| keysolve HS, its corpus (port) | 2.980 | 3.241 | 3.646 | 4.143 | 4.817 | 5.371 | 6.038 | 7.105 | 8.959 |
| keysolve FS, its corpus (port) | 0.131 | 0.184 | 0.245 | 0.285 | 0.340 | 0.397 | 0.469 | 0.653 | 1.040 |
| keysolve ONE, its corpus (port) | 1.397 | 1.850 | 2.121 | 2.270 | 2.423 | 2.584 | 2.775 | 2.993 | 3.595 |

### The bundled layouts

English news, the Library's settings unless a column names another text; Layer taps per 100
symbols (0 where none, T-34's 0.003 on English included), Extra keys per symbol. Onehand is the same
under both sets.

| Layout | HSB (Doc set) | HSB (cyanophage-like) | FSB (Doc set) | FSB (cyanophage-like) | Onehand in | Onehand out | In + out | Layer taps: en | pt | en, all symbols | Markdown | C family | Python family | Extra keys: en | pt | C family |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Aptmak | 4.922 | 3.229 | 0.196 | 0.253 | 1.431 | 0.526 | 1.957 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| APTv3 | 4.882 | 3.205 | 0.276 | 0.105 | 1.891 | 0.586 | 2.477 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Ben Vallack Piano | 5.241 | 3.464 | 0.000 | 0.000 | 1.851 | 0.991 | 2.842 | 16.57 | 15.50 | 16.17 | 15.21 | 16.84 | 18.12 | 0.169 | 0.157 | 0.277 |
| Bird | 1.996 | 1.309 | 0.198 | 0.397 | 0.406 | 0.967 | 1.373 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Bird 30 | 2.214 | 1.453 | 0.202 | 0.403 | 0.387 | 0.926 | 1.313 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Canary | 2.210 | 1.451 | 0.056 | 0.465 | 1.157 | 0.805 | 1.962 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Cem Aksoylar's Colemak-DH | 4.822 | 3.186 | 0.192 | 0.173 | 1.631 | 0.943 | 2.574 | 0 | 0 | 0 | 0 | 0 | 0 | 0.003 | 0.002 | 0.045 |
| Colemak | 5.409 | 3.510 | 0.205 | 0.243 | 1.642 | 0.939 | 2.581 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Colemak-DH | 5.304 | 3.441 | 0.216 | 0.170 | 1.642 | 0.939 | 2.581 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Dusk | 1.588 | 1.043 | 0.018 | 0.543 | 0.698 | 0.807 | 1.505 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Dvorak | 4.582 | 3.006 | 0.088 | 0.073 | 0.300 | 0.381 | 0.681 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Engram | 2.338 | 1.544 | 0.437 | 0.381 | 1.578 | 0.284 | 1.862 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Enthium | 3.485 | 2.303 | 0.181 | 0.113 | 0.856 | 0.212 | 1.068 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.087 |
| Finch | 1.418 | 0.937 | 0.076 | 0.486 | 1.409 | 0.738 | 2.147 | 0 | 0 | 0 | 0 | 0 | 0 | 0.002 | -0.006 | 0.064 |
| Focal | 3.634 | 2.385 | 0.079 | 0.435 | 0.185 | 0.804 | 0.989 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Gallium | 2.643 | 1.734 | 0.225 | 0.926 | 0.462 | 0.827 | 1.289 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Graphite | 2.241 | 1.463 | 0.129 | 0.488 | 0.529 | 0.790 | 1.319 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Hands Down Gold | 4.430 | 2.929 | 0.568 | 0.301 | 0.929 | 0.096 | 1.025 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.022 | 0.083 |
| Hands Down Neu | 3.445 | 2.276 | 0.628 | 0.421 | 0.807 | 0.081 | 0.888 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Hands Down Promethium | 3.932 | 2.599 | 0.282 | 0.110 | 1.410 | 0.135 | 1.545 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.022 | 0.083 |
| Hands Down Vibranium | 3.903 | 2.580 | 0.282 | 0.294 | 0.986 | 0.083 | 1.069 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.022 | 0.083 |
| Magic Romak | 4.925 | 3.256 | 0.056 | 0.690 | 1.141 | 0.763 | 1.904 | 5.62 | 5.31 | 5.52 | 4.89 | 6.13 | 7.27 | 0.058 | 0.041 | 0.160 |
| Magic Sturdy | 3.080 | 2.035 | 0.265 | 0.203 | 0.898 | 0.593 | 1.491 | 0 | 0 | 0 | 0 | 0 | 0 | -0.034 | -0.006 | 0.080 |
| Nerps | 2.289 | 1.502 | 0.339 | 1.000 | 0.342 | 1.185 | 1.527 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Night | 2.628 | 1.725 | 0.030 | 0.591 | 0.437 | 1.068 | 1.505 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Nordrassil | 2.103 | 1.389 | 0.195 | 0.382 | 0.954 | 0.070 | 1.024 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Qwerty | 4.746 | 3.079 | 0.884 | 1.373 | 1.365 | 1.488 | 2.853 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Recurva | 2.385 | 1.565 | 0.229 | 0.419 | 0.568 | 1.142 | 1.710 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Romak | 5.262 | 3.479 | 0.271 | 0.646 | 1.007 | 0.714 | 1.720 | 0.51 | 3.73 | 0.49 | 0.52 | 1.94 | 3.06 | 0.007 | 0.026 | 0.117 |
| RSTHD | 4.471 | 2.920 | 0.075 | 0.077 | 1.610 | 0.351 | 1.962 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.109 |
| SNTH | 1.607 | 1.055 | 0.178 | 0.628 | 0.342 | 1.002 | 1.344 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Sturdy | 2.859 | 1.876 | 0.137 | 0.465 | 1.308 | 0.750 | 2.057 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| Sunlight | 3.297 | 2.152 | 0.095 | 0.048 | 0.678 | 0.164 | 0.842 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |
| T-34 | 2.574 | 1.702 | 0.021 | 0.522 | 2.488 | 0.837 | 3.325 | 0 | 3.01 | 0 | 0 | 0 | 0 | -0.001 | 0.053 | -0.005 |
| Uno | 1.783 | 1.178 | 0.066 | 0.144 | 1.528 | 0.779 | 2.308 | 0 | 0 | 0 | 0 | 0 | 0 | 0.000 | 0.000 | 0.000 |

Qwerty and Colemak-DH cannot type `'` and `-` on the English letters (0.68% of the symbols left
untyped), nor accented letters on the Portuguese (3.62%) or most of code's symbols (16.79% of the C
family); a symbol a layout cannot type is left out of what Layer taps and Extra keys divide by.
