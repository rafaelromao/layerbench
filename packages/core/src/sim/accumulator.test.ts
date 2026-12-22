import { describe, expect, it } from 'vitest';
import { eighteenKeys } from '../fixtures/boards.js';
import { compileLayout } from '../layout/compile.js';
import { explain } from './resolver.js';

/** Eighteen keys: `l` on LTR, `s` on LHR, `a` on RHR, space on L0, which holds Numbers, where `1` is on LHI. */
const compiled = compileLayout(eighteenKeys());
const OPTS = { caseMode: 'fold' as const, crossWord: 'reset' as const };

describe('what the resolver hands the accumulator, in order', () => {
  it('lets the keys still held come up after the last word', () => {
    const steps = explain(compiled, 'al1', OPTS).steps.map((s) => `${s.key}:${s.kind}`);
    expect(steps).toEqual(['RHR:tap', 'LTR:tap', 'L0:hold_press', 'LHI:tap', 'L0:hold_release']);
  });
});
