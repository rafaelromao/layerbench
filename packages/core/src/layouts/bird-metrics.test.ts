import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { analysisRun, typedLayout } from '../analysis/settings.js';
import { librarySettings, loadSample } from '../generate/tables.js';
import { compileLayout } from '../layout/compile.js';
import { bundledLayout } from './index.js';

/**
 * Bird's real-corpus metrics on the Library's English news sample, the same path the Library ranks
 * on (`directional-roll-bands.ts`, `measureRolls`): 100,000 symbols, the `layouts_doc` preset.
 */

/** The value of one measured rule, as the roll-band calibration reads it. */
function metricValue(results: ReturnType<typeof analyze>['results'], id: string): number {
  const value = results.find((result) => result.id === id)?.value;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`no finite ${id} metric`);
  }
  return value;
}

describe('bird metrics on the Library sample', () => {
  it('effort and SFB on 100,000 symbols of English news', async () => {
    const settings = librarySettings('en-general', 'layouts_doc');
    const sample = await loadSample({ settings });
    const { options } = analysisRun(sample.settings, sample.text);
    const bird = bundledLayout('bird');
    expect(bird, 'the bird layout is bundled').toBeDefined();
    const typed = typedLayout(compileLayout(bird!), sample.settings.without);
    const { results } = analyze(typed, sample.stream, options);

    const effort = metricValue(results, 'effort');
    const sfb = metricValue(results, 'sfb');

    expect(Math.round(effort * 10) / 10).toBe(80.3);
    expect(Math.round(sfb * 1000) / 1000).toBe(1.029);
  });

  it('types every character of the case-preserving sample, 0.02% untyped at most', async () => {
    const settings = {
      ...librarySettings('en-general', 'layouts_doc'),
      caseMode: 'model' as const,
      textClass: 'letters+digits+symbols' as const,
    };
    const sample = await loadSample({ settings });
    const { options } = analysisRun(sample.settings, sample.text);
    const bird = bundledLayout('bird');
    const typed = typedLayout(compileLayout(bird!), sample.settings.without);
    const report = analyze(typed, sample.stream, options);

    // The app's untyped share (Workbench.tsx `share`): what the layout cannot type, of the text
    // typed or not.
    const missed = [...report.coverage.unproducible.values()].reduce((a, b) => a + b, 0);
    const all = report.stats.symbols + missed;
    const percent = all > 0 ? (missed / all) * 100 : 0;

    expect(percent.toFixed(2)).toBe('0.02');
  });
});
