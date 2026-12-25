import { type CompiledLayout, lettersMissing, producibleSymbols, unrated } from '@layerbench/core';
import { useEffect, useMemo, useRef } from 'react';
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
  /** Whether the report is of this layout, or an estimate of it, and not of the one before an edit. */
  current = true,
): { report: ReportDTO | null; missing: readonly string[] } {
  const producible = useMemo(() => (typed ? producibleSymbols(typed) : new Set<string>()), [typed]);
  const lacks = useMemo(
    () =>
      report && typed
        ? lettersMissing(
            textLanguage,
            producible,
            report.coverage.unproducible.map(([symbol]) => symbol),
          )
        : [],
    [report, typed, producible, textLanguage],
  );
  // What the layout of the report shown lacked, while that is not this one.
  const lacked = useRef(lacks);
  useEffect(() => {
    if (current) lacked.current = lacks;
  }, [current, lacks]);
  const missing = current || lacks.length > 0 ? lacks : lacked.current;
  return useMemo(() => {
    if (!report || missing.length === 0) return { report, missing };
    return {
      report: {
        ...report,
        results: unrated(report.results),
        score: { ...report.score, value: null },
      },
      missing,
    };
  }, [report, missing]);
}
