import { describe, expect, it } from 'vitest';
import { compileLayout } from '../layout/compile.js';
import type { Binding, Layout } from '../layout/types.js';
import { explain, type SimulateOptions, simulate } from './resolver.js';

/**
 * A layer a key leaves on, by a toggle or a switch, is left again for a character it hides: the
 * press that turns it off is one of the word's.
 */

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
const tog = (layer: string): Binding => ({ kind: 'tog', layer });

/**
 * Letters on the base layer, `a` `b` `c` on the right home row, and digits over them on `num`,
 * which RBR toggles. `num` is transparent but for the digits, so RBR turns it off as well.
 */
function board(
  base: Record<string, Binding> = {},
  num: Record<string, Binding> = {},
  more: Partial<Layout> = {},
): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'A toggled layer',
    hostLocale: 'symbols',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          RHI: kp('a'),
          RHM: kp('b'),
          RHR: kp('c'),
          RBR: tog('num'),
          L0: kp(' '),
          ...base,
        },
      },
      {
        id: 'num',
        bindings: { '*': { kind: 'trans' }, RHI: kp('1'), RHM: kp('2'), RHR: kp('€'), ...num },
      },
    ],
    ...more,
  };
}

const fold: SimulateOptions = { caseMode: 'fold', crossWord: 'reset' };

function run(layout: Layout, text: string, options = fold) {
  const compiled = compileLayout(layout);
  const t = explain(compiled, text, options);
  return {
    out: t.steps.map((s) => s.symbols).join(''),
    keys: t.steps.filter((s) => s.kind !== 'hold_release').map((s) => s.key),
    missing: Object.fromEntries(t.coverage.unproducible),
    stats: simulate(compiled, text, options).tables.stats,
  };
}

describe('a layer left on by a toggle', () => {
  it('is left by the key that turned it on, for a character it hides', () => {
    const t = run(board(), '1a');
    expect(t.missing).toEqual({});
    expect(t.out).toBe('1a');
    expect(t.keys).toEqual(['RBR', 'RHI', 'RBR', 'RHI']);
  });
});
