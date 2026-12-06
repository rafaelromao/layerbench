# Directional roll bands

The Keyboard Layouts Doc rates combined Rolls and the in:out ratio, not the two directional
percentages independently. LayerBench's directional rulers describe relative roll prevalence among
layouts; they are not absolute ergonomic ratings.

## Calibration

The [review of PR #241](https://github.com/rafaelromao/layerbench/pull/241#pullrequestreview-6212090539)
reported the engine's Inward and Outward percentages for all 35 bundled layouts on English news,
using the Library's settings (Layouts Doc rules). The measurements below are transcribed at the
review's precision of one decimal place. A subsequent review confirmed the same band
populations with unrounded measurements.

Run `pnpm roll-bands` to reproduce the measurements, current band populations and proposed
bounds using the shipped corpus and current bundled layouts. The normal core test suite measures
the populations on the **checked-in** rulers, not freshly computed cut points. Each of the nine
bands must have a population within two layouts of the ideal (the Library size divided by nine,
rounded to the nearest integer, with at least one layout per band). For 34–36 layouts, this is
2–6 layouts per band. Both the unrounded and rounded measurements must meet that tolerance;
their populations may differ by at most one layout per band, to allow an ordinary edit near a
rounding boundary. Routine additions, removals and small layout edits therefore do not require
new thresholds merely because the exact percentiles moved.

When the tolerance is exceeded, run the measurement command and review its proposed cut points.
If the rulers need recalibration, update the documented bounds and regression tests and run
`pnpm goldens`. Recalibration stays an explicit, reviewed decision, not an automatic part of
Library edits. The reference table below records the original calibration sample.

The original 2:1 split of combined Rolls thresholds did not fit this sample: median in:out ratio
1.24, median inward share 0.55. Independent rulers avoid imposing that split.

For each direction, sort its values, cut near ranks round(35 × k / 9) for k = 1…8,
and use the midpoint of the neighboring values. When a cut splits a tied value, move it past the
entire tie before taking the midpoint. For example, the inward cut at rank 19 moves past both
25.9 values to rank 20; the outward cut does the same for the two 21.1 values. The inward cut at
rank 23 moves past the two 28.0 values to rank 24. The bounds are fixed, not recomputed per
layout, corpus or selection. Both presets count directional rolls the same way.

| Metric | Upper bounds (%) | Counts in nine bands (low to high) |
|---|---|---|
| Inward | 21.05 · 23.3 · 24.7 · 25.65 · 26.15 · 28.05 · 30.05 · 33.2 | 4 · 4 · 4 · 4 · 4 · 4 · 3 · 4 · 4 |
| Outward | 13.95 · 15.2 · 16.5 · 19.85 · 21.5 · 22.9 · 24.25 · 25.0 | 4 · 4 · 4 · 4 · 4 · 3 · 4 · 4 · 4 |

Both remain higher-is-better, consistent with combined Rolls and the comparison view: more rolls
in either direction can replace less desirable trigrams. This does not assert that outward rolls
are equally desirable as inward ones, or that trading inward for outward is an improvement.
The ratio independently measures directional preference; neither component has composite-score
weight, and the combined Rolls and ratio rulers remain unchanged.

## Reference measurements

| Layout | Inward (%) | Outward (%) |
|---|---:|---:|
| qwerty | 20.3 | 17.3 |
| dvorak | 23.9 | 15.5 |
| hands-down-gold | 26.4 | 13.8 |
| uno | 25.7 | 16.2 |
| engram | 28.1 | 14.6 |
| bird-30 | 19.3 | 23.9 |
| hands-down-neu | 32.3 | 10.9 |
| bird | 19.4 | 24.5 |
| nordrassil | 29.9 | 14.1 |
| nerps | 20.0 | 24.1 |
| hands-down-vibranium | 34.3 | 10.3 |
| sunlight | 24.9 | 19.8 |
| graphite | 22.1 | 22.6 |
| night | 24.9 | 19.9 |
| hands-down-promethium | 31.3 | 13.6 |
| gallium | 21.8 | 23.2 |
| enthium | 30.2 | 14.9 |
| snth | 29.8 | 15.7 |
| focal | 23.7 | 22.1 |
| caksoylar | 25.8 | 20.8 |
| colemak | 25.9 | 21.1 |
| colemak-dh | 25.9 | 21.1 |
| aptv3 | 32.8 | 14.2 |
| sturdy | 23.4 | 24.5 |
| canary | 24.5 | 23.9 |
| recurva | 23.2 | 25.2 |
| finch | 27.1 | 21.9 |
| ben-vallack-piano | 22.2 | 27.4 |
| aptmak | 33.6 | 16.3 |
| dusk | 25.6 | 24.4 |
| magic-sturdy | 25.5 | 24.8 |
| rsthd | 34.5 | 16.7 |
| t-34 | 34.0 | 19.2 |
| romak | 28.0 | 26.2 |
| magic-romak | 28.0 | 26.2 |
