import { type CompiledLayout, lettersMissing, producibleSymbols, unrated } from '@layerbench/core';
import { useMemo } from 'react';
import type { ReportDTO } from '../engine/protocol.js';

/**
 * A report as it is shown, and the letters its layout lacks. Without a letter the text needs, words
 * are left out of it, which makes every number look better than it is: the numbers are shown, and
 * none is rated, by a badge, a colour or a score. A letter lost by an edit takes the ratings with it
 * at once; one put back brings them when the layout has been typed with it.
 */
export function useRated(
  report: ReportDTO | null,
  /** The layout as typed, without the features left out. */
  typed: CompiledLayout | null,
  textLanguage: string | undefined,
): { report: ReportDTO | null; missing: string[] } {
  const producible = useMemo(() => (typed ? producibleSymbols(typed) : new Set<string>()), [typed]);
  return useMemo(() => {
    if (!report || !typed) return { report, missing: [] };
    const untyped = report.coverage.unproducible.map(([symbol]) => symbol);
    const missing = lettersMissing(textLanguage, producible, untyped);
    if (missing.length === 0) return { report, missing };
    return {
      report: {
        ...report,
        results: unrated(report.results),
        score: { ...report.score, value: null },
      },
      missing,
    };
  }, [report, typed, producible, textLanguage]);
}
