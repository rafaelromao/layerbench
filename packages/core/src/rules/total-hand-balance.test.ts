import { expect, it } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { analysisRun, typedLayout } from '../analysis/settings.js';
import { librarySettings, loadSample } from '../generate/tables.js';
import { compileLayout } from '../layout/compile.js';
import { BUNDLED_LAYOUTS } from '../layouts/index.js';
import { HAND_LEANS_BOUND } from './catalog.js';
import { evaluate } from './engine.js';

it.runIf(process.env.HAND_BANDS === '1')(
  'measures total hand balance on both news samples',
  async () => {
    for (const corpus of ['en-general', 'pt-br-general']) {
      const sample = await loadSample({ settings: librarySettings(corpus, 'layouts_doc') });
      const { options } = analysisRun(sample.settings, sample.text);
      const set = sample.settings.rules;
      const rules = set.rules.filter((r) => r.id === 'total_hand_balance');
      expect(rules).toHaveLength(1);
      const preset = { ...set, rules };
      const samples = { no_space: [] as number[], with_space: [] as number[] };
      for (const layout of BUNDLED_LAYOUTS) {
        const typed = typedLayout(compileLayout(layout), sample.settings.without);
        const { simulation } = analyze(typed, sample.stream, { ...options, ruleSet: preset });
        for (const universe of ['no_space', 'with_space'] as const) {
          const [result] = evaluate(simulation, typed, {
            ...preset,
            globals: { ...preset.globals, universe },
          }).results;
          const gap = result.value;
          if (typeof gap !== 'number' || !Number.isFinite(gap))
            throw new Error(`Missing gap for ${layout.id}`);
          expect(result.band.label).toBe(gap <= 10 ? 'even' : gap <= 20 ? 'leans' : 'heavy');
          samples[universe].push(gap);
        }
      }
      for (const [universe, gaps] of Object.entries(samples)) {
        gaps.sort((a, b) => a - b);
        const mid = Math.floor(gaps.length / 2);
        const median = (gaps[mid] + gaps[gaps.length - 1 - mid]) / 2;
        const even = gaps.filter((gap) => gap <= 10).length;
        const heavy = gaps.filter((gap) => gap > 20).length;
        // Apply the Hand Balance threshold to the same total gaps to isolate the effect of the scale.
        const heavyAtHandBalanceThreshold = gaps.filter((gap) => gap > HAND_LEANS_BOUND).length;
        console.log({
          corpus,
          universe,
          median,
          even,
          leans: gaps.length - even - heavy,
          heavy,
          heavyAtHandBalanceThreshold,
        });
      }
    }
  },
  180_000,
);
