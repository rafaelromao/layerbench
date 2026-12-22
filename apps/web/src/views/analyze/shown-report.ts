import {
  type AnalysisSettings,
  type CompiledLayout,
  type Layout,
  type RuleSet,
  toCanonicalJson,
} from '@layerbench/core';
import type { RelabelRequest, ReportDTO } from '../../engine/protocol.js';
import type { LastEdit } from '../edit/reducer.js';

/**
 * Which numbers Analyze shows while its layout is edited: the analysis of the layout on screen, an
 * estimate of it re-scored from the last one, or the last there was, marked stale. A report is of a
 * layout as the editor holds it, compared by identity: Undo brings the very layout back, and the
 * numbers made on it are current again at once, while a layout written anew to the same content
 * waits for its own analysis.
 */

/** A report, and the layout and settings it was made on. */
export interface Made<S extends AnalysisSettings | null = AnalysisSettings | null> {
  report: ReportDTO;
  layout: Layout;
  settings: S;
}

export interface ShownReport {
  /**
   * What the numbers show: the analysis of this layout, an estimate of it, or the last there was.
   * None while a custom rule set is read, or when it will not open: the set before's would stand in.
   */
  shown: ReportDTO | null;
  /** Of this layout, on these settings: one made on rules changed since is the last there was. */
  current: boolean;
  /** An estimate after a swap, of this layout, while its analysis runs. */
  provisional: boolean;
  /** Numbers shown that are neither of this layout and settings nor an estimate of it. */
  stale: boolean;
  /** The rules the numbers shown were rated on, where they are known. */
  rules: RuleSet | undefined;
}

/**
 * The numbers to show, from the last report that landed, the estimate of a swap, and the
 * analysis' report as it is, for the layout on screen and the settings it is analyzed on.
 */
export function shownReport({
  read,
  layout,
  settings,
  report,
  landed,
  estimate,
}: {
  /** Whether the rule set the settings name is read. */
  read: boolean;
  layout: Layout;
  settings: AnalysisSettings | null;
  report: ReportDTO | null;
  landed: Made | null;
  estimate: Made<AnalysisSettings> | null;
}): ShownReport {
  const current = landed !== null && landed.layout === layout && landed.settings === settings;
  const provisional = !current && estimate !== null && estimate.layout === layout;
  const shown = !read
    ? null
    : provisional && estimate
      ? estimate.report
      : (landed?.report ?? report);
  const stale = shown !== null && !current && !provisional;
  const rules = provisional && estimate ? estimate.settings.rules : landed?.settings?.rules;
  return { shown, current, provisional, stale, rules };
}

/**
 * The report that lands, of the layout and settings on screen when it came: a report lands only
 * for the request still standing. None for a provisional report, nor for none: the last that landed
 * stays, shown stale, while the next analysis runs or beside an error.
 */
export function landedFrom(
  report: ReportDTO | null,
  layout: Layout,
  settings: AnalysisSettings | null,
): Made | null {
  return report && !report.provisional ? { report, layout, settings } : null;
}

/**
 * What to re-score, when the edit just made can be estimated from the last report: a swap changes
 * which key types which symbol, nothing else, so the press log already typed can be re-scored in
 * milliseconds, as long as they are of the layout the swap was made on, on these settings. A swap
 * across layers waits for the analysis. `layout` is the layout in hand, after the swap.
 */
export function estimateFor(
  lastEdit: LastEdit | null,
  landed: Made | null,
  settings: AnalysisSettings | null,
  compiled: CompiledLayout,
  layout: Layout,
): RelabelRequest | null {
  const last = lastEdit;
  // Re-scoring exchanges two keys of one layer: a swap across layers waits for the analysis.
  if (last?.status !== 'landed' || last.edit.kind !== 'swap' || last.edit.toLayer) return null;
  if (!landed || landed.layout !== last.before || landed.settings !== settings) return null;
  const swap = last.edit;
  const layerIdx = compiled.layerIndex.get(swap.layer);
  const posA = compiled.keyIndex.get(swap.from);
  const posB = compiled.keyIndex.get(swap.to);
  if (layerIdx === undefined || posA === undefined || posB === undefined || !settings) return null;
  return {
    baseKey: landed.report.key,
    layout: toCanonicalJson(layout),
    layerIdx,
    posA,
    posB,
    settings,
  };
}
