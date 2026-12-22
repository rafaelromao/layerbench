import { describe, expect, it } from 'vitest';
import { BANDS } from './catalog.js';
import {
  agrees,
  cutPoints,
  fits,
  measureRolls,
  populationRange,
  populations,
  ROLL_IDS,
} from './directional-roll-bands.js';

describe('directional roll calibration on the Library’s English news', () => {
  it('keeps ties together when choosing the cut points', () => {
    const values = Array.from({ length: 18 }, (_, i) => i);
    values[4] = values[3];
    expect(cutPoints(values)).toEqual([1.5, 4, 5.5, 7.5, 9.5, 11.5, 13.5, 15.5]);
  });

  it('allows a single layout to be added, removed or moved to another band', () => {
    const baseline = [4, 4, 4, 4, 4, 4, 3, 4, 4];
    for (const size of [34, 35, 36]) {
      expect(populationRange(size)).toEqual({ min: 2, max: 6 });
    }
    for (let from = 0; from < baseline.length; from++) {
      const removed = [...baseline];
      removed[from]--;
      expect(fits(removed, 34)).toBe(true);
      const added = [...baseline];
      added[from]++;
      expect(fits(added, 36)).toBe(true);
      for (let to = 0; to < baseline.length; to++) {
        const moved = [...removed];
        moved[to]++;
        expect(fits(moved, 35)).toBe(true);
      }
    }
    // A pile-up like the original 2:1 ruler, or an empty band, still needs review.
    expect(fits([0, 1, 2, 2, 2, 2, 2, 2, 22], 35)).toBe(false);
    expect(fits([0, 5, 5, 5, 4, 4, 4, 4, 4], 35)).toBe(false);
  });

  it('tolerates one rounded measurement crossing a cut, but not substantial disagreement', () => {
    const bounds = [10, 20, 30, 40, 50, 60, 70, 80];
    const values = [10.04, 15, 25, 35, 45, 55, 65, 75, 85];
    const counts = populations(values, bounds);
    const rounded = populations(
      values.map((value) => Math.round(value * 10) / 10),
      bounds,
    );
    expect(counts).not.toEqual(rounded);
    expect(agrees(counts, rounded)).toBe(true);
    expect(agrees([2, 4, 4, 4, 4, 4, 4, 4, 5], [4, 2, 4, 4, 4, 4, 4, 4, 5])).toBe(false);
  });

  it('keeps the checked-in rulers representative', { timeout: 180_000 }, async () => {
    const measured = await measureRolls();
    for (const id of ROLL_IDS) {
      const values = measured.map((row) => row[id]);
      const rounded = values.map((value) => Math.round(value * 10) / 10);
      const bounds = BANDS[id].bounds;
      const counts = populations(values, bounds);
      const roundedCounts = populations(rounded, bounds);
      const allowed = populationRange(values.length);
      const hint = `${id}: ${allowed.min}–${allowed.max} per band; run pnpm roll-bands`;
      expect(fits(counts, values.length), `${hint}; exact counts: ${counts}`).toBe(true);
      expect(fits(roundedCounts, values.length), `${hint}; rounded: ${roundedCounts}`).toBe(true);
      expect(agrees(counts, roundedCounts), `${id}: rounding changed populations`).toBe(true);
    }
  });
});
