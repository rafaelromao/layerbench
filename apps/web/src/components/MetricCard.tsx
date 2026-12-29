import type { RuleItem, RuleResult, RuleSet } from '@layerbench/core';
import { type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { HelpTopic } from '../guide/help.js';
import { formatItem, formatPart, formatValue, metricCode } from './format.js';
import { type CardParts, MetricHelp } from './MetricHelp.js';
import { BandBadge, isHeadline } from './Metrics.js';
import { RuleSources } from './RuleSources.js';
import { STEP_NAME, StepNav } from './StepNav.js';
import { useSwipe } from './use-swipe.js';

const FINGER_ORDER = ['LP', 'LR', 'LM', 'LI', 'LT', 'RT', 'RI', 'RM', 'RR', 'RP'] as const;

export function FingerBars({
  values,
  tall = false,
}: {
  values: Partial<Record<string, number>>;
  /** Drawn at twice the height, for a card shown enlarged. */
  tall?: boolean;
}) {
  const max = Math.max(...Object.values(values).map((v) => v ?? 0));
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
  const max = Math.max(...bars.map((b) => b.value));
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

/**
 * What a card draws of a result, decided in one place: the card draws it, and what its **?** opens
 * says a part for each.
 */
function drawnOf(result: RuleResult): CardParts {
  const any = (values: Partial<Record<string, number>>) =>
    Object.values(values).some((v) => (v ?? 0) > 0);
  // A rule that breaks its number down by rows, columns or layers draws that, not its fingers.
  const broken = result.breakdown_by !== undefined;
  const fingers = !broken && Object.keys(result.per_finger).length > 0;
  return {
    badge: Boolean(result.band.label),
    fingers: fingers && any(result.per_finger),
    breakdownBars: broken && any(result.breakdown),
    hands: Object.keys(result.per_hand).length > 0,
    breakdownNumbers: !fingers && !broken && Object.keys(result.breakdown).length > 0,
    list: result.items.length > 0,
  };
}

/** A click on a control inside a card is the control's own; anywhere else it enlarges the card. */
const onControl = (e: MouseEvent) =>
  (e.target as HTMLElement).closest('button, a, summary, details, input, select, label') !== null;

/** The rule a number is of, found as its sources are: where ids repeat, the last that is on. */
const ruleOf = (result: RuleResult, ruleSet: RuleSet | undefined) =>
  ruleSet?.rules.findLast((r) => r.id === result.id && r.enabled !== false);

/** The dialog that says what a metric's card shows, and what opens it: nothing without its rule. */
function useMetricHelp(
  result: RuleResult,
  ruleSet: RuleSet | undefined,
): { onExplain?: () => void; help: ReactNode } {
  /** The metric explained, by id: another shown in its place is not. */
  const [explaining, setExplaining] = useState<string | null>(null);
  const rule = ruleOf(result, ruleSet);
  if (!rule || !ruleSet) return { help: null };
  return {
    onExplain: () => setExplaining(result.id),
    help: explaining === result.id && (
      <MetricHelp
        name={nameOf(result)}
        rule={rule}
        ruleSet={ruleSet}
        drawn={drawnOf(result)}
        onClose={() => setExplaining(null)}
      />
    ),
  };
}

/**
 * One rule's result as a card. A click on the card, away from its controls, shows it enlarged in a
 * popup: the bars twice as tall, item labels in full, the text a size up.
 */
export function MetricCard(props: MetricProps) {
  const { result, ruleSet, selectedItem = null, ...shared } = props;
  // The enlarged copy is drawn only while it is open, so the page holds each card once.
  const [open, setOpen] = useState(false);
  const { onExplain, help } = useMetricHelp(result, ruleSet);
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a click anywhere is a shortcut; the keyboard has the Enlarge button in the header. */}
      <section
        id={`metric-${result.id}`}
        className={`lb-card card bg-base-100 border shadow-sm cursor-zoom-in border-base-300`}
        onClick={(e) => {
          if (!onControl(e)) setOpen(true);
        }}
      >
        <div className="card-body gap-3 p-4">
          <MetricBody {...props} onEnlarge={() => setOpen(true)} onExplain={onExplain} />
        </div>
      </section>
      {/* Beside the card, not in it: React would pass a click in either on to the card, which
          enlarges. */}
      {open && (
        <MetricDialog
          {...shared}
          ruleSet={ruleSet}
          results={[result]}
          selected={{ ruleId: result.id, item: selectedItem }}
          onClose={() => setOpen(false)}
        />
      )}
      {help}
    </>
  );
}

/**
 * Metrics enlarged in a popup, one at a time, the first on opening. More than one have a navigator
 * under them, as a board has for its layers, and a finger swipes from one to the next. It opens as
 * it is drawn; its button, Escape or a click beside it closes it.
 */
export function MetricDialog({
  results,
  selected = null,
  closeOnPick = false,
  onHighlightItem,
  onClose,
  ...shared
}: Omit<MetricProps, 'result' | 'selectedItem'> & {
  /** At least one. */
  results: readonly RuleResult[];
  /** The item outlined on the board, and the rule it is of. */
  selected?: { ruleId: string | null; item: number | null } | null;
  /** Close on an item picked, for a page whose board is under the popup. */
  closeOnPick?: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    // Opening on Close, not on the first row, which would read as picked.
    close.current?.focus();
  }, []);

  const [asked, setAsked] = useState(0);
  // An analysis landing while it is open can leave fewer.
  const at = Math.min(asked, results.length - 1);
  const result = results[at];
  const many = results.length > 1;
  const step = (delta: 1 | -1) => {
    if (results[at + delta]) setAsked(at + delta);
  };
  const swipe = useSwipe(step);
  // Another metric starts at its top, however far down the last was read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the metric is the trigger, not an input.
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [at]);
  const { onExplain, help } = useMetricHelp(result, shared.ruleSet);

  return (
    <>
      <dialog
        ref={dialog}
        className="modal"
        aria-labelledby={titleId}
        onClose={onClose}
        // The page under a modal dialog is out of reach, its shortcuts with it: Undo would change
        // the layout unseen.
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div
          className={`modal-box max-w-3xl border border-base-300 flex flex-col gap-4 ${
            // One height for all of them, so the navigator stays under the finger that steps.
            many ? 'h-[min(85dvh,44rem)]' : ''
          }`}
        >
          {/* A long list scrolls above the navigator, which stays in sight. */}
          <div
            ref={body}
            className={
              many ? 'flex flex-1 flex-col gap-4 min-w-0 min-h-0 overflow-y-auto' : 'contents'
            }
            {...(many && swipe)}
          >
            <MetricBody
              {...shared}
              result={result}
              selectedItem={selected?.ruleId === result.id ? selected.item : null}
              onHighlightItem={(ruleId, index) => {
                // Closed, rather than taken off the page, so that focus goes back to its button.
                if (closeOnPick) dialog.current?.close();
                onHighlightItem?.(ruleId, index);
              }}
              large
              titleId={titleId}
              onExplain={onExplain}
            />
          </div>
          {many && (
            <StepNav
              label="Metrics"
              what="metric"
              at={at}
              count={results.length}
              onStep={step}
              large
              slotClass="flex-1"
              className="border-t border-base-300 pt-3"
            >
              <span className={STEP_NAME} title={result.label}>
                {result.label}
              </span>
            </StepNav>
          )}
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
        <form method="dialog" className="modal-backdrop">
          <button type="submit">close</button>
        </form>
      </dialog>
      {/* Beside the dialog, not in it: React would pass its closing on to this one's. */}
      {help}
    </>
  );
}

/** A metric's name as its card has it: its code, where it has one, before what it is called. */
function nameOf({ id, label }: RuleResult): string {
  const code = metricCode(id, label);
  return code === null ? label : `${code} - ${label}`;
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
  onExplain,
}: MetricProps & {
  large?: boolean;
  titleId?: string;
  onEnlarge?: () => void;
  /** Opens what the card shows, in words; absent where there is no rule to read them from. */
  onExplain?: () => void;
}) {
  const drawn = drawnOf(result);
  const hands = Object.entries(result.per_hand).sort(([a], [b]) => a.localeCompare(b));
  const breakdown = Object.entries(result.breakdown).slice(0, large ? undefined : 12);
  const maxItem = Math.max(0, ...result.items.map((i) => i.percent ?? i.count ?? 0));
  // A word's `percent` is its effort per character; any other list's is a percentage. The rule's
  // `source` tells them apart, and the unit does not: Effort is one too, with a list of shares.
  const ofWords = ruleOf(result, ruleSet)?.source === 'word';
  const text = large ? 'text-sm' : 'text-xs';
  // What goes before the name in the heading, apart from it.
  const code = metricCode(result.id, result.label);
  const prefix = code === null ? null : `${code} -`;

  return (
    <>
      {/* The title takes the room left, so the number sits at the right of every card, beside the
          enlarge button, whether or not the card says what it counts. */}
      <header className="flex items-start justify-between gap-3">
        {/* The room after the name is the ?’s, taken from before the Enlarge button and not from it. */}
        <div className="min-w-0 flex-1 mr-2">
          {/* The ? is beside the heading, on its last line, and not in it: the name is the heading's. */}
          <div className={large ? 'text-lg' : 'text-sm'}>
            <h3 id={titleId} className="inline font-semibold">
              {/* The code apart from the name, which stays the heading's own text. */}
              {prefix && (
                <>
                  <span>{prefix}</span>{' '}
                </>
              )}
              {result.label}
            </h3>
            {onExplain && (
              <button
                type="button"
                className="lb-explain"
                aria-haspopup="dialog"
                aria-label={`About ${nameOf(result)}`}
                title="What this card shows"
                onClick={onExplain}
              >
                <span aria-hidden="true">?</span>
              </button>
            )}
          </div>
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
            className="btn btn-ghost btn-xs btn-square -mx-2 -mt-1 opacity-60"
            aria-label={`Enlarge ${nameOf(result)}`}
            title="Enlarge"
            onClick={onEnlarge}
          >
            ⤢
          </button>
        )}
      </header>

      {drawn.breakdownBars && result.breakdown_by && (
        <BreakdownBars
          bars={breakdownBars(result.breakdown, result.breakdown_by, layerNames)}
          noun={BREAKDOWN_NOUN[result.breakdown_by]}
          tall={large}
        />
      )}
      {drawn.fingers && <FingerBars values={result.per_finger} tall={large} />}

      {drawn.hands && (
        <div className={`flex gap-3 ${text} opacity-70 font-mono`}>
          {hands.map(([hand, v]) => (
            <span key={hand}>
              {hand}: {v.toFixed(1)}%
            </span>
          ))}
        </div>
      )}

      {drawn.breakdownNumbers && (
        <div className={`flex flex-wrap gap-x-3 gap-y-1 ${text} font-mono opacity-70`}>
          {breakdown.map(([k, v]) => (
            <span key={k}>
              {k}: {v.toFixed(2)}
            </span>
          ))}
        </div>
      )}

      {drawn.list && (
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
                    {ofWords && item.percent !== undefined
                      ? formatPart(item.percent, 'effort')
                      : formatItem(item)}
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
