import { writeFileSync } from 'node:fs';
import { corePath } from '../src/golden/paths.js';
import { measureAllEfforts } from '../src/lang/measure.js';
import { effortsFileText } from '../src/lang/performance.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The writer of the bundled layouts' Efforts on each language's text: `pnpm languages`, which
 * bundles this file into `dist/` and runs it with Node.
 *
 * It analyzes every bundled layout on every language's text (`measure.ts`) and writes the Efforts,
 * lowest first, to `src/lang/efforts.json`: what the editor's "Measure languages" counts a layout's
 * own Effort against. Review the diff.
 */
await withinTimeLimit('pnpm languages', 300_000, async () => {
  writeFileSync(corePath('src/lang/efforts.json'), effortsFileText(await measureAllEfforts()));
});
