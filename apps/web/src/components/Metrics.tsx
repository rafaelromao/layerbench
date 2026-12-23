import { humanBand, type RuleResult } from '@layerbench/core';
import { type HelpTopic, helpHref } from '../guide/help.js';
import { formatValue, qualityBadge, qualityBorder, shortLabel } from './format.js';

/**
 * The two numbers a layout is judged by first, and sorted by wherever layouts are listed: overall
 * effort as cyanophage computes it, and same-finger bigrams.
 */
export const HEADLINE_IDS = ['effort', 'sfb'] as const;

/** The metrics shown above the fold: the headline pair, then the rest in a fixed order. */
export const SUMMARY_IDS = [
  ...HEADLINE_IDS,
  'sfs',
  'lsb',
  'fsb',
  'hsb',
  'alternation',
  'rolls',
  'roll_in',
  'roll_out',
  'onehand',
  'redirect',
  'pinky_off',
  'hand_balance',
  'total_hand_balance',
  'layer_taps_per_100',
  'extra_keystrokes',
];

/** The numbers a selected key shows its part of first; the rest are one tap away. */
export const KEY_STATS_IDS = [
  ...HEADLINE_IDS,
  'sfs',
  'lsb',
  'fsb',
  'hsb',
  'alternation',
  'rolls',
  'redirect',
  'pinky_off',
  'finger_travel',
  'layer_taps_per_100',
];

/**
 * A band's name on a pill, coloured by whether it is good. Given the part of the guide that
 * explains the ruler it was read on, the pill is a link to it: Effort and SFB, the two numbers a
 * layout is ranked by, say how they are rated. It opens in a new tab, as a "?" does.
 */
export function BandBadge({ band, ruler }: { band: RuleResult['band']; ruler?: HelpTopic }) {
  if (!band.label) return null;
  const name = humanBand(band.label);
  const look = `lb-band badge badge-xs ${qualityBadge(band)}`;
  if (!ruler) return <span className={look}>{name}</span>;
  return (
    <a
      href={helpHref(ruler)}
      target="_blank"
      rel="noopener"
      className={`${look} lb-band-link`}
      aria-label={`${name}: how it is rated, ${ruler.topic} (opens in a new tab)`}
      title={`How it is rated: ${ruler.topic}`}
    >
      {name}
    </a>
  );
}

/** Whether a metric is one of the two a layout is judged by, whose badge leads to its ruler. */
export function isHeadline(id: string): boolean {
  return (HEADLINE_IDS as readonly string[]).includes(id);
}

export function SummaryStrip({
  results,
  ids = SUMMARY_IDS,
  onSelect,
  ruler,
}: {
  results: RuleResult[];
  ids?: string[];
  onSelect?: (id: string) => void;
  /** Where Effort's and SFB's badges lead: the ruler of the rule set the numbers were rated on. */
  ruler?: HelpTopic;
}) {
  const byId = new Map(results.map((r) => [r.id, r]));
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
        const look = `lb-stat ${qualityBorder(r.band)}`;
        if (ruler && isHeadline(id)) {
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
                  <button type="button" className="lb-stat-main" onClick={() => onSelect(id)}>
                    {inner}
                  </button>
                ) : (
                  inner
                )}
                <BandBadge band={r.band} ruler={ruler} />
              </div>
            </li>
          );
        }
        const body = (
          <>
            {inner}
            <BandBadge band={r.band} />
          </>
        );
        return (
          <li key={id}>
            {/* A card that leads nowhere is not a button: it would be a tab stop that does nothing. */}
            {onSelect ? (
              <button
                type="button"
                title={r.note ?? r.label}
                onClick={() => onSelect(id)}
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
    </ul>
  );
}
