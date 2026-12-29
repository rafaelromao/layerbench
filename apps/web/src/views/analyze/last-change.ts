import { type AnalysisSettings, type Layout, toCanonicalJson } from '@layerbench/core';
import { useEffect, useState } from 'react';
import { formatValue, shortLabel } from '../../components/format.js';
import { HEADLINE_IDS } from '../../components/Metrics.js';
import type { ReportDTO } from '../../engine/protocol.js';
import type { Made } from './shown-report.js';

/** What an edit did to the numbers a layout is judged by, and to what it can type of the text. */
export interface NumbersChange {
  /** Effort and SFB, as they read before and after; one that reads the same is left out. */
  numbers: { id: string; label: string; from: string; to: string }[];
  /**
   * The characters of the text it types no more, and those it did not type before. The numbers leave
   * out the words of a character it cannot type, so a letter lost can lower them: never told apart.
   */
  lost: string[];
  gained: string[];
}

/** The change from one report to another, of the same text on the same settings. */
export function changeBetween(from: ReportDTO, to: ReportDTO): NumbersChange {
  const read = (report: ReportDTO, id: string) => {
    const r = report.results.find((result) => result.id === id);
    return r && { label: shortLabel(r.id, r.label), value: formatValue(r.value, r.unit) };
  };
  const untyped = (report: ReportDTO) => report.coverage.unproducible.map(([symbol]) => symbol);
  const before = untyped(from);
  const after = untyped(to);
  return {
    numbers: HEADLINE_IDS.flatMap((id) => {
      const was = read(from, id);
      const is = read(to, id);
      return was && is && was.value !== is.value
        ? [{ id, label: is.label, from: was.value, to: is.value }]
        : [];
    }),
    lost: after.filter((symbol) => !before.includes(symbol)),
    gained: before.filter((symbol) => !after.includes(symbol)),
  };
}

/** Whether two layouts type alike: all of them is the same but what only names or describes one. */
export function typeAlike(a: Layout, b: Layout): boolean {
  const typed = (layout: Layout) => {
    const { id, name, author, description, link, languages, ...rest } = layout;
    return JSON.stringify(toCanonicalJson({ ...rest, name: '' }));
  };
  return a === b || typed(a) === typed(b);
}

/** The last analysis there was, and the change that led to it. */
export interface Changes {
  basis: Made | null;
  change: NumbersChange | null;
}

/**
 * The changes once `made` has landed. Another text or rule set is no edit, and its numbers compare
 * with none before; a new name leaves the last change standing.
 */
export function changesAfter({ basis, change }: Changes, made: Made): Changes {
  if (basis?.settings !== made.settings) return { basis: made, change: null };
  if (typeAlike(basis.layout, made.layout)) return { basis: made, change };
  return { basis: made, change: changeBetween(basis.report, made.report) };
}

/**
 * What the last edit did to the numbers, as Undo and Redo do too: from the analysis before it to
 * the one after, or, until that lands, to a swap's estimate. Null before any edit.
 */
export function useLastChange({
  shown,
  current,
  provisional,
  layout,
  settings,
}: {
  shown: ReportDTO | null;
  current: boolean;
  provisional: boolean;
  layout: Layout;
  settings: AnalysisSettings | null;
}): NumbersChange | null {
  const [changes, setChanges] = useState<Changes>({ basis: null, change: null });
  useEffect(() => {
    if (shown && current)
      setChanges((so) =>
        so.basis?.report === shown && so.basis.layout === layout
          ? so
          : changesAfter(so, { report: shown, layout, settings }),
      );
  }, [shown, current, layout, settings]);
  const { basis, change } = changes;
  return provisional && shown && basis?.settings === settings
    ? changeBetween(basis.report, shown)
    : change;
}
