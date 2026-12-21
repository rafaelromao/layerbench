import { humanBand, type RuleItem, type RuleResult, type RuleSet } from '@layerbench/core';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { type HelpTopic, helpHref } from '../guide/help.js';
import {
  formatItem,
  formatValue,
  metricCode,
  qualityBadge,
  qualityBorder,
  shortLabel,
} from './format.js';
import { RuleSources } from './RuleSources.js';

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

const FINGER_ORDER = ['LP', 'LR', 'LM', 'LI', 'LT', 'RT', 'RI', 'RM', 'RR', 'RP'] as const;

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

export function FingerBars({
  values,
  tall = false,
}: {
  values: Partial<Record<string, number>>;
  /** Drawn at twice the height, for a card shown enlarged. */
  tall?: boolean;
}) {
  const max = Math.max(0, ...Object.values(values).map((v) => v ?? 0));
  if (!(max > 0)) return null;
  return (
    <div
      className={`flex items-end gap-1 ${tall ? 'h-28' : 'h-14'}`}
      role="img"
      aria-label="Per finger distribution"
    >
      {FINGER_ORDER.map((f) => {
        const v = values[f] ?? 0;
        return (
          <div key={f} className="flex flex-col items-center gap-1 flex-1">
            <div
              className={`w-full rounded-sm bg-primary/70 ${f === 'LT' || f === 'RT' ? 'opacity-70' : ''}`}
              style={{ height: `${((v / max) * (tall ? 96 : 44)).toFixed(1)}px` }}
              title={`${f}: ${v.toFixed(2)}%`}
            />
            <span className={`font-mono opacity-60 ${tall ? 'text-xs' : 'text-[9px]'}`}>{f}</span>
          </div>
        );
      })}
    </div>
  );
}

/** What a breakdown is keyed by, as the card names it: the bars are "share by row". */
const BREAKDOWN_NOUN: Record<NonNullable<RuleResult['breakdown_by']>, string> = {
  row: 'row',
  col: 'column',
  layer: 'layer',
  key_kind: 'key kind',
  hand: 'hand',
};
/** Rows as the board has them, top to thumb. */
const ROW_NAMES = ['Top', 'Home', 'Bottom', 'Thumb'];
/** A finger's columns from the outside in; the thumbs' presses after them, apart. */
const COLUMN_NAMES = ['Outer pinky', 'Pinky', 'Ring', 'Middle', 'Index', 'Inner'];
const HAND_NAMES: Record<string, string> = { L: 'Left', R: 'Right', both: 'Both' };

interface Bar {
  key: string;
  label: string;
  value: number;
}

/**
 * A breakdown as bars, in the order the board puts them: rows top to thumb, columns from the
 * outside in with the thumbs last, layers by number and named as the layout names them, hands left
 * to right; key kinds busiest first.
 */
function breakdownBars(
  breakdown: Record<string, number>,
  by: NonNullable<RuleResult['breakdown_by']>,
  layerNames?: readonly string[],
): Bar[] {
  const entries = Object.entries(breakdown);
  const place = (key: string): number => {
    if (by === 'hand') return ['L', 'R', 'both'].indexOf(key);
    if (by === 'col' && key === 'thumb') return COLUMN_NAMES.length;
    return Number(key);
  };
  const label = (key: string): string => {
    switch (by) {
      case 'row':
        return key === '-1' ? 'Number' : (ROW_NAMES[Number(key)] ?? key);
      case 'col':
        return key === 'thumb' ? 'Thumb' : (COLUMN_NAMES[Number(key)] ?? key);
      case 'layer':
        return layerNames?.[Number(key)] || key;
      case 'hand':
        return HAND_NAMES[key] ?? key;
      default:
        return key;
    }
  };
  const sorted =
    by === 'key_kind'
      ? entries.sort(([, a], [, b]) => b - a)
      : entries.sort(([a], [b]) => place(a) - place(b));
  return sorted.map(([key, value]) => ({ key, label: label(key), value }));
}

/** The bars of a breakdown, each named and with its share, in place of the fingers'. */
function BreakdownBars({
  bars,
  noun,
  tall = false,
}: {
  bars: Bar[];
  noun: string;
  /** Drawn at twice the height, for a card shown enlarged. */
  tall?: boolean;
}) {
  const max = Math.max(0, ...bars.map((b) => b.value));
  if (!(max > 0)) return null;
  const small = tall ? 'text-xs' : 'text-[9px]';
  return (
    <div
      className={`flex items-end gap-1 ${tall ? 'min-h-28' : 'min-h-14'}`}
      role="img"
      aria-label={`Share by ${noun}`}
    >
      {bars.map((b) => (
        <div key={b.key} className="flex flex-col items-center gap-0.5 flex-1 min-w-0">
          <span className={`font-mono tabular-nums opacity-70 ${small}`}>
            {b.value.toFixed(1)}%
          </span>
          <div
            className="w-full rounded-sm bg-primary/70"
            style={{ height: `${((b.value / max) * (tall ? 96 : 44)).toFixed(1)}px` }}
            title={`${b.label}: ${b.value.toFixed(2)}%`}
          />
          <span className={`lb-bar-label opacity-60 truncate max-w-full ${small}`}>{b.label}</span>
        </div>
      ))}
    </div>
  );
}

interface MetricProps {
  result: RuleResult;
  selectedItem?: number | null;
  onHighlightItem?: (ruleId: string, index: number) => void;
  /** The rule set the number was counted on, whose rule's sources are cited. */
  ruleSet?: RuleSet;
  /** Where Effort's and SFB's badge leads: the ruler of the rule set the number was rated on. */
  ruler?: HelpTopic;
  /** Names the keys of an item, which its label does not: it says what they typed. */
  describeItem?: (item: RuleItem) => string | null;
  /** The names of the layers of the layout the number was counted on, by index. */
  layerNames?: readonly string[];
}

/** A click on a control inside a card is the control's own; anywhere else it enlarges the card. */
const onControl = (e: MouseEvent) =>
  (e.target as HTMLElement).closest('button, a, summary, details, input, select, label') !== null;

/**
 * One rule's result as a card. A click on the card, away from its controls, shows it enlarged in a
 * popup: the bars twice as tall, item labels in full, the text a size up.
 */
export function MetricCard(props: MetricProps) {
  const { result } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  // The enlarged copy is drawn only while it is open, so the page holds each card once.
  const [open, setOpen] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open || dialog.current?.open) return;
    dialog.current?.showModal();
    // Opening on Close, not on the first row, which would read as picked.
    close.current?.focus();
  }, [open]);
  const titleId = `metric-${result.id}-enlarged-title`;
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a click anywhere is a shortcut; the keyboard has the Enlarge button in the header. */}
      <section
        id={`metric-${result.id}`}
        className={`lb-card card bg-base-100 border shadow-sm cursor-zoom-in ${qualityBorder(result.band)}`}
        onClick={(e) => {
          if (!onControl(e)) setOpen(true);
        }}
      >
        <div className="card-body gap-3 p-4">
          <MetricBody {...props} onEnlarge={() => setOpen(true)} />
        </div>
      </section>
      <dialog
        ref={dialog}
        className="modal"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
      >
        {open && (
          <div
            className={`modal-box max-w-3xl border ${qualityBorder(result.band)} flex flex-col gap-4`}
          >
            <MetricBody {...props} large titleId={titleId} />
            <div className="modal-action mt-0">
              <button
                ref={close}
                type="button"
                className="btn btn-sm"
                onClick={() => dialog.current?.close()}
              >
                Close
              </button>
            </div>
          </div>
        )}
        <form method="dialog" className="modal-backdrop">
          <button type="submit">close</button>
        </form>
      </dialog>
    </>
  );
}

function MetricBody({
  result,
  selectedItem,
  onHighlightItem,
  ruleSet,
  ruler,
  describeItem,
  layerNames,
  large = false,
  titleId,
  onEnlarge,
}: MetricProps & { large?: boolean; titleId?: string; onEnlarge?: () => void }) {
  // A rule that breaks its number down by rows, columns or layers draws that, not its fingers.
  const bars = result.breakdown_by
    ? breakdownBars(result.breakdown, result.breakdown_by, layerNames)
    : null;
  const hasFingers = !bars && Object.keys(result.per_finger).length > 0;
  const hands = Object.entries(result.per_hand).sort(([a], [b]) => a.localeCompare(b));
  const breakdown = Object.entries(result.breakdown).slice(0, large ? undefined : 12);
  const maxItem = Math.max(0, ...result.items.map((i) => i.percent ?? i.count ?? 0));
  const text = large ? 'text-sm' : 'text-xs';
  // What goes before the name, in the heading and in the Enlarge button's name alike.
  const code = metricCode(result.id, result.label);
  const prefix = code === null ? null : `${code} -`;

  return (
    <>
      {/* The title takes the room left, so the number sits at the right of every card, beside the
          enlarge button, whether or not the card says what it counts. */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className={`font-semibold ${large ? 'text-lg' : 'text-sm'}`}>
            {/* The code apart from the name, which stays the heading's own text. */}
            {prefix && (
              <>
                <span>{prefix}</span>{' '}
              </>
            )}
            {result.label}
          </h3>
          {result.note && <p className={`${text} opacity-60`}>{result.note}</p>}
        </div>
        <div className="text-right shrink-0">
          <div className={`font-mono tabular-nums ${large ? 'text-3xl' : 'text-xl'}`}>
            {formatValue(result.value, result.unit)}
          </div>
          <BandBadge band={result.band} ruler={isHeadline(result.id) ? ruler : undefined} />
        </div>
        {onEnlarge && (
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-square -mr-2 -mt-1 opacity-60"
            aria-label={`Enlarge ${prefix ? `${prefix} ` : ''}${result.label}`}
            title="Enlarge"
            onClick={onEnlarge}
          >
            ⤢
          </button>
        )}
      </header>

      {bars && result.breakdown_by && (
        <BreakdownBars bars={bars} noun={BREAKDOWN_NOUN[result.breakdown_by]} tall={large} />
      )}
      {hasFingers && <FingerBars values={result.per_finger} tall={large} />}

      {hands.length > 0 && (
        <div className={`flex gap-3 ${text} opacity-70 font-mono`}>
          {hands.map(([hand, v]) => (
            <span key={hand}>
              {hand}: {v.toFixed(1)}%
            </span>
          ))}
        </div>
      )}

      {!hasFingers && !bars && breakdown.length > 0 && (
        <div className={`flex flex-wrap gap-x-3 gap-y-1 ${text} font-mono opacity-70`}>
          {breakdown.map(([k, v]) => (
            <span key={k}>
              {k}: {v.toFixed(2)}
            </span>
          ))}
        </div>
      )}

      {result.items.length > 0 && (
        <ol className={`lb-items space-y-1 ${large ? 'lb-items-large' : ''}`}>
          {result.items.map((item, i) => {
            const v = item.percent ?? item.count ?? 0;
            const width = maxItem > 0 ? (v / maxItem) * 100 : 0;
            const keys = describeItem?.(item) ?? null;
            const own = item.then ? `${item.label}: what its last key was pressed for` : item.label;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: rank is the identity of a row
              <li key={`${item.label}-${i}`} className={text}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    title={keys ? `${own}\n${keys}` : own}
                    // A pair ending on a layer key opens what that key was pressed for.
                    aria-haspopup={item.then ? 'dialog' : undefined}
                    onClick={() => onHighlightItem?.(result.id, i)}
                    className={`font-mono text-left ${large ? 'w-48 break-words' : 'w-16 truncate'} ${
                      item.then ? 'underline decoration-dotted underline-offset-2' : ''
                    } ${selectedItem === i ? 'text-primary font-bold' : ''}`}
                  >
                    {item.label}
                  </button>
                  <div
                    className={`flex-1 rounded bg-base-200 overflow-hidden ${large ? 'h-2.5' : 'h-1.5'}`}
                  >
                    <div className="h-full bg-primary/60" style={{ width: `${width}%` }} />
                  </div>
                  <span className="font-mono tabular-nums opacity-70 w-16 text-right">
                    {formatItem(item)}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <RuleSources ruleId={result.id} ruleSet={ruleSet} />
    </>
  );
}
