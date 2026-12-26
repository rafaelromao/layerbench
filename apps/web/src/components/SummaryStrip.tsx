import { RATINGS, type RuleResult, ratingOf } from '@layerbench/core';
import type { MouseEvent } from 'react';
import type { HelpTopic } from '../guide/help.js';
import { formatValue, shortLabel } from './format.js';
import { BandBadge, isHeadline, SUMMARY_IDS } from './Metrics.js';

/**
 * A rating as bars, one lit for poor to five for great, so that a strip of numbers is read at a glance
 * and not by colour alone. The badge over it says it in a word.
 */
function RatingBars({ band }: { band: RuleResult['band'] }) {
  const rating = ratingOf(band);
  if (!rating) return null;
  const lit = RATINGS.length - RATINGS.indexOf(rating);
  return (
    <span className={`lb-rating-bars lb-rate-${rating}`} aria-hidden="true">
      {RATINGS.map((r, i) => (
        <span key={r} className={i < lit ? 'lb-bar-lit' : ''} />
      ))}
    </span>
  );
}

/**
 * The numbers a layout is summed up in, each a box with its badge. Apart from `Metrics`, whose badge
 * the Library's cards have too: the Library, which the site opens on, does not load this.
 */
export function SummaryStrip({
  results,
  ids = SUMMARY_IDS,
  onSelect,
  others = null,
  popup = false,
  ruler,
}: {
  results: RuleResult[];
  ids?: string[];
  onSelect?: (id: string) => void;
  /** An item past the metrics, for the ones that have none: how many, and the id it selects. */
  others?: { id: string; count: number } | null;
  /** Selecting opens a popup. The badges lead nowhere then: a tap anywhere in a box is for it. */
  popup?: boolean;
  /** Where Effort's and SFB's badges lead: the ruler of the rule set the numbers were rated on. */
  ruler?: HelpTopic;
}) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const select = (e: MouseEvent<HTMLButtonElement>, id: string) => {
    // Closed, a popup hands focus back to what had it, and Safari gives a button none for a tap.
    if (popup) e.currentTarget.focus({ preventScroll: true });
    onSelect?.(id);
  };
  const opens = popup ? ('dialog' as const) : undefined;
  return (
    // Every number in a box of the same width, so the strip reads as a table rather than a pile.
    <ul className="lb-stats" aria-label="Summary metrics">
      {ids.map((id) => {
        const r = byId.get(id);
        if (!r) return null;
        const inner = (
          <>
            <span className="lb-stat-label">{shortLabel(r.id, r.label)}</span>
            <span className="lb-stat-value">{formatValue(r.value, r.unit)}</span>
          </>
        );
        const look = 'lb-stat border-base-300';
        if (ruler && !popup && isHeadline(id)) {
          // The badge leads to the guide, and a link cannot sit inside the stat's button: the button
          // holds the name and the number, stretched over the whole box so that a click anywhere
          // in it selects the metric, and the badge sits above it in the same box.
          return (
            <li key={id}>
              <div
                title={r.note ?? r.label}
                className={`${look} ${onSelect ? 'relative transition hover:border-[var(--lb-ring)]' : ''}`}
              >
                {onSelect ? (
                  <button type="button" className="lb-stat-main" onClick={(e) => select(e, id)}>
                    {inner}
                  </button>
                ) : (
                  inner
                )}
                <BandBadge band={r.band} ruler={ruler} />
                <RatingBars band={r.band} />
              </div>
            </li>
          );
        }
        const body = (
          <>
            {inner}
            <BandBadge band={r.band} />
            <RatingBars band={r.band} />
          </>
        );
        return (
          <li key={id}>
            {/* A card that leads nowhere is not a button: it would be a tab stop that does nothing. */}
            {onSelect ? (
              <button
                type="button"
                title={r.note ?? r.label}
                aria-haspopup={opens}
                onClick={(e) => select(e, id)}
                className={`${look} transition hover:border-[var(--lb-ring)]`}
              >
                {body}
              </button>
            ) : (
              <div title={r.note ?? r.label} className={look}>
                {body}
              </div>
            )}
          </li>
        );
      })}
      {others && onSelect && (
        <li>
          <button
            type="button"
            title="The rule set's metrics that belong to none of these"
            aria-haspopup={opens}
            onClick={(e) => select(e, others.id)}
            className="lb-stat border-base-300 transition hover:border-[var(--lb-ring)]"
          >
            <span className="lb-stat-label">Other</span>
            <span className="lb-stat-value">{others.count}</span>
            <span className="text-xs opacity-70">
              {others.count === 1 ? 'more metric' : 'more metrics'}
            </span>
          </button>
        </li>
      )}
    </ul>
  );
}
