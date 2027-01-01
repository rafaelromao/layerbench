# Directional roll bands

The Keyboard Layouts Doc rates combined Rolls and the in:out ratio, not the two directional
percentages independently. LayerBench's directional rulers describe relative roll prevalence among
layouts; they are not absolute ergonomic ratings.

## Calibration

[Issue #559](https://github.com/rafaelromao/layerbench/issues/559) added direct thumb letters
to the trigram sample. On English news with the Library defaults (Layouts Doc, Space off), the
previous rulers then placed 1–7 layouts in each Inward band and 2–8 in each Outward band.
Both exceeded the 2–6 range. The new cuts below use the same calibration method and 35 layouts.
The combined Rolls and in:out ratio scales are unchanged.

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

Sort the percentages for each direction separately, rounded to tenths. For each of the
eight cuts, use the nearest rank to 35 × k / 9, advance past any tie and take the midpoint
between the neighboring values. Both presets use these fixed thresholds across corpora.

| Metric | Upper bounds (%) | Counts in nine bands (low to high) |
|---|---|---|
| Inward | 21.05 · 23.05 · 23.8 · 24.9 · 26.25 · 27.8 · 29.4 · 32.2 | 4 · 4 · 4 · 4 · 4 · 3 · 4 · 5 · 3 |
| Outward | 13.45 · 15.45 · 17.6 · 20.95 · 21.35 · 22.9 · 24.3 · 25.7 | 4 · 4 · 4 · 4 · 3 · 4 · 4 · 5 · 3 |

Both scales reward higher roll percentages. The ratio measures directional preference.

## Reference measurements

| Layout | Inward (%) | Outward (%) |
|---|---:|---:|
| magic-romak | 28.0 | 26.2 |
| romak | 28.0 | 26.2 |
| qwerty | 20.3 | 17.3 |
| dvorak | 23.9 | 15.5 |
| colemak | 25.9 | 21.1 |
| colemak-dh | 25.9 | 21.1 |
| graphite | 22.1 | 22.6 |
| gallium | 21.8 | 23.2 |
| canary | 24.5 | 23.9 |
| sturdy | 23.4 | 24.5 |
| aptv3 | 32.8 | 14.2 |
| hands-down-neu | 32.1 | 11.1 |
| night | 22.9 | 21.5 |
| dusk | 24.2 | 25.2 |
| recurva | 23.2 | 25.2 |
| focal | 23.7 | 22.1 |
| nerps | 20.0 | 24.1 |
| engram | 28.0 | 14.5 |
| sunlight | 23.3 | 20.8 |
| snth | 27.2 | 17.7 |
| aptmak | 30.0 | 17.5 |
| bird | 19.3 | 24.9 |
| bird-30 | 19.3 | 23.9 |
| hands-down-gold | 31.2 | 12.3 |
| hands-down-promethium | 28.8 | 15.3 |
| hands-down-vibranium | 32.1 | 12.7 |
| rsthd | 32.3 | 15.4 |
| t-34 | 31.1 | 19.9 |
| magic-sturdy | 25.3 | 25.1 |
| nordrassil | 34.5 | 12.4 |
| finch | 26.6 | 20.2 |
| caksoylar | 25.7 | 21.3 |
| uno | 24.2 | 21.4 |
| ben-vallack-piano | 22.3 | 27.6 |
| enthium | 27.6 | 16.7 |
