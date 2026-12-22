import type { AnalysisSettings, CompiledLayout, Layout } from '@layerbench/core';
import { useEffect, useState } from 'react';
import type { AnalysisClient, ReportDTO } from '../../engine/protocol.js';
import type { LastEdit } from '../edit/reducer.js';
import {
  estimateFor,
  landedFrom,
  type Made,
  type ShownReport,
  shownReport,
} from './shown-report.js';

/**
 * Which numbers Analyze shows (`shownReport`), kept as the layout is edited: the last report that
 * landed, and the estimate a swap asks for, each with the layout and settings it was made on. Two
 * effects, in this order: a report landing, then an edit asking for an estimate.
 */
export function useShownReport({
  read,
  layout,
  compiled,
  lastEdit,
  settings,
  report,
  client,
}: {
  /** Whether the rule set the settings name is read. */
  read: boolean;
  /** The layout in the editor now, and as compiled. */
  layout: Layout;
  compiled: CompiledLayout;
  /** What the last edit did: a swap within one layer can be estimated. */
  lastEdit: LastEdit | null;
  /** The settings it is analyzed on: none until the rule set is read. */
  settings: AnalysisSettings | null;
  /** The analysis' report as it is. */
  report: ReportDTO | null;
  client: Pick<AnalysisClient, 'relabel'>;
}): ShownReport {
  const [landed, setLanded] = useState<Made | null>(null);
  // A report lands only for the request still standing, so it is of the layout and settings of the
  // render it came in, which this effect, run after that render, reads.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a report coming lands; an edit or new settings must not
  useEffect(() => {
    const made = landedFrom(report, layout, settings);
    // None leaves the last that landed, shown stale.
    if (made) setLanded(made);
  }, [report]);

  // A swap can be re-scored at once from the press log already typed, until the layout as edited is
  // typed afresh.
  const [estimate, setEstimate] = useState<Made<AnalysisSettings> | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new edit can ask for an estimate; a report landing later must not
  useEffect(() => {
    const request = estimateFor(lastEdit, landed, settings, compiled, layout);
    if (!request) return;
    let cancelled = false;
    client
      .relabel(request)
      .then((dto) => {
        if (!cancelled && dto) setEstimate({ report: dto, layout, settings: request.settings });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lastEdit]);

  return shownReport({ read, layout, settings, report, landed, estimate });
}
