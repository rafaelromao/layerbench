import { BANDS } from '../src/rules/catalog.js';
import {
  cutPoints,
  measureRolls,
  populationRange,
  populations,
  ROLL_IDS,
} from '../src/rules/directional-roll-bands.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The directional roll measurements on the Library's English news, the band populations on the
 * checked-in rulers and proposed cut points, printed for review
 * (`docs/research/directional-roll-bands.md`): `pnpm roll-bands`, which bundles this file into
 * `dist/` and runs it with Node. It writes nothing.
 */
await withinTimeLimit('pnpm roll-bands', 180_000, async () => {
  const measured = await measureRolls();
  console.log(JSON.stringify(measured, null, 2));
  for (const id of ROLL_IDS) {
    const values = measured.map((row) => row[id]);
    const rounded = values.map((value) => Math.round(value * 10) / 10);
    const bounds = BANDS[id].bounds;
    const proposedBounds = cutPoints(values);
    console.log(
      JSON.stringify({
        id,
        bounds,
        counts: populations(values, bounds),
        roundedCounts: populations(rounded, bounds),
        allowed: populationRange(values.length),
        proposedBounds,
        proposedCounts: populations(values, proposedBounds),
      }),
    );
  }
});
