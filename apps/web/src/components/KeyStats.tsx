import { type CompiledLayout, legend, legendText, type RuleItem, ratingOf } from '@layerbench/core';
import { useState } from 'react';
import { type KeyNumberRow, keyNumbers } from '../engine/key-numbers.js';
import type { KeyStatsDTO, ReportDTO } from '../engine/protocol.js';
import { HELP } from '../guide/help.js';
import { Collapsible } from './Collapsible.js';
import { eachGrapheme } from './fit-label.js';
import {
  describeKeys,
  formatItem,
  formatKeyShare,
  formatPart,
  formatValue,
  RATING_NAMES,
  shortLabel,
} from './format.js';
import { HelpLink } from './HelpLink.js';
import { KEY_STATS_IDS } from './Metrics.js';
import { PressedFor, reachedLayer } from './PairBreakdown.js';

/** An n-gram picked from a key's list, to be outlined on the board. */
export interface KeyItemSelection {
  ruleId: string;
  item: RuleItem;
}

/** How many of a rule's n-grams through the key show before the rest are asked for. */
const FIRST_ITEMS = 6;

function percentOf(share: number): string {
  const p = share * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
}

export interface KeyStatsProps {
  compiled: CompiledLayout;
  /** The layout the lists were counted on: `compiled` less the features switched off. */
  typed?: CompiledLayout;
  report: ReportDTO;
  keyId: string;
  layer: number;
  stats: KeyStatsDTO | null;
  updating: boolean;
  onSelectItem?: (selection: KeyItemSelection) => void;
}

/** The name of the layer a key's numbers are for. */
export function keyStatsLayer({ compiled, layer }: Pick<KeyStatsProps, 'compiled' | 'layer'>) {
  return compiled.layers[layer]?.name ?? String(layer);
}

/** Name the key by its binding and position, so identical or empty keys stay distinguishable. */
export function keyStatsIdentity({
  compiled,
  keyId,
  layer,
}: Pick<KeyStatsProps, 'compiled' | 'keyId' | 'layer'>) {
  const pos = compiled.keyIndex.get(keyId);
  const binding = pos === undefined ? undefined : compiled.layers[layer]?.bindings[pos];
  const label = binding ? legendText(legend(compiled, binding)).trim() : '';
  if (!label) return keyId;
  // A macro's legend can be a whole paragraph. Keep the binding recognizable, not the heading
  // taller than the metrics; the position and layer are always stated in full.
  const prefix: string[] = [];
  for (const grapheme of eachGrapheme(label)) {
    if (prefix.length === 24) return `${prefix.join('')}… (${keyId})`;
    prefix.push(grapheme);
  }
  return `${label} (${keyId})`;
}

/** What goes beside the heading of a key's numbers: where they are explained, and their state. */
export function KeyStatsExtra({ updating }: Pick<KeyStatsProps, 'updating'>) {
  return (
    <>
      <HelpLink help={HELP.keyNumbers} />
      {updating && <span className="text-[11px] opacity-60">updating…</span>}
    </>
  );
}

/** A key's numbers as a group of its own on the page, headed with the key and layer. */
export function KeyStats(props: KeyStatsProps) {
  if (!props.compiled.keyIndex.has(props.keyId)) return null;
  return (
    <Collapsible
      id="analyze.keyNumbers"
      title={
        <>
          Key Numbers{' '}
          <span className="font-normal opacity-60">
            · <span className="font-mono">{keyStatsIdentity(props)}</span> on {keyStatsLayer(props)}
          </span>
        </>
      }
      extra={<KeyStatsExtra updating={props.updating} />}
    >
      <KeyStatsBody {...props} />
    </Collapsible>
  );
}

/**
 * What a key produces on the layer shown: its share of the presses, its part of every number that
 * adds up over keys — each key's parts add up to the number, as the heat map draws them — the
 * n-grams of each it takes part in, and for a layer key what it was pressed for. The parts follow
 * whatever report is shown, an estimate included; the lists come from the worker a moment later.
 */
export function KeyStatsBody({
  compiled,
  report,
  keyId,
  layer,
  stats,
  updating,
  onSelectItem,
  typed = compiled,
}: KeyStatsProps) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showNext, setShowNext] = useState(false);
  const key = compiled.keyIndex.get(keyId);
  if (key === undefined) return null;

  const layerName = keyStatsLayer({ compiled, layer });
  const numbers = keyNumbers(report, key, layer);
  const pressed = numbers.presses + numbers.chordPresses;
  const shown: KeyNumberRow[] = all
    ? numbers.rows
    : KEY_STATS_IDS.map((id) => numbers.rows.find((r) => r.result.id === id)).filter(
        (r): r is KeyNumberRow => r !== undefined,
      );
  const listOf = (id: string) => stats?.rules.find((r) => r.id === id);
  const next = stats?.next ?? [];

  return (
    <div className="lb-key-stats space-y-2">
      <p className="text-xs">
        {pressed === 0 ? (
          <span className="opacity-70">Not pressed on {layerName} in this text.</span>
        ) : (
          <>
            <span className="font-mono tabular-nums">
              {formatKeyShare(numbers.total > 0 ? numbers.presses / numbers.total : 0)}
            </span>{' '}
            of the presses ({numbers.presses.toLocaleString('en-US')})
            {numbers.chordPresses > 0 && (
              <span>, and {numbers.chordPresses.toLocaleString('en-US')} in combos</span>
            )}
            {numbers.layerTaps > 0 && (
              <span>
                , {numbers.layerTaps === numbers.presses ? 'every one' : numbers.layerTaps} to reach
                a layer
              </span>
            )}
          </>
        )}
      </p>

      {pressed > 0 && (
        <ul className="lb-key-parts" aria-label={`Parts of ${keyId} on ${layerName}`}>
          {shown.map(({ result, part, share }) => {
            const list = listOf(result.id);
            const body = (
              <>
                <span className="lb-key-part-label">{shortLabel(result.id, result.label)}</span>
                <span className="font-mono tabular-nums">{formatPart(part, result.unit)}</span>
                <span className="opacity-60 max-sm:sr-only">
                  {' '}
                  of {formatValue(result.value, result.unit)}
                </span>
                <span className="font-mono tabular-nums opacity-70 ml-auto">
                  {share === null ? '–' : percentOf(share)}
                </span>
              </>
            );
            const rating = ratingOf(result.band);
            const look = `lb-key-part border-l-4 ${rating ? `lb-rate-${rating}` : ''} ${
              part === 0 ? 'opacity-50' : ''
            }`;
            return (
              <li
                key={result.id}
                // Its edge is the number's rating, not the part's: the word for it is here.
                title={rating ? `${result.label}: ${RATING_NAMES[rating]}` : undefined}
              >
                {list && list.items.length > 0 ? (
                  <button
                    type="button"
                    className={`${look} w-full text-left hover:bg-base-200`}
                    aria-expanded={open === result.id}
                    onClick={() => setOpen(open === result.id ? null : result.id)}
                  >
                    {body}
                  </button>
                ) : (
                  <div className={look}>{body}</div>
                )}
                {open === result.id && list && (
                  <KeyItems
                    label={`${result.label} through ${keyId} on ${layerName}`}
                    compiled={typed}
                    items={list.items}
                    busy={updating}
                    onSelect={(item) => onSelectItem?.({ ruleId: result.id, item })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pressed > 0 && numbers.rows.length > KEY_STATS_IDS.length && (
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAll(!all)}>
          {all ? 'Fewer numbers' : `Every number (${numbers.rows.length})`}
        </button>
      )}

      {next.length > 0 && (
        <div className="text-xs space-y-1">
          <p>
            <span className="font-semibold">Pressed for: </span>
            {next.slice(0, 6).map((n, i) => (
              <span key={`${n.layer}-${n.key}-${n.label}`}>
                {i > 0 && ' · '}
                <span className="font-mono">{n.label}</span> {percentOf(n.share)}
              </span>
            ))}
            {next.length > 6 && ' …'}
          </p>
          <button
            type="button"
            className="btn btn-xs"
            aria-haspopup="dialog"
            onClick={() => setShowNext(true)}
          >
            On {compiled.layers[reachedLayer(next)]?.name ?? 'its'} board
          </button>
          {showNext && (
            <PressedFor
              compiled={compiled}
              next={next}
              onClose={() => setShowNext(false)}
              title={
                <>
                  <span className="font-mono">{keyId}</span>
                  <span className="font-normal opacity-60"> · pressed for</span>
                </>
              }
              description={(reached) => (
                <>
                  The keys pressed right after {keyId} on {layerName}, on {reached}, and each one's
                  share of them.
                </>
              )}
            />
          )}
        </div>
      )}
    </div>
  );
}

function KeyItems({
  label,
  compiled,
  items,
  busy,
  onSelect,
}: {
  label: string;
  compiled: CompiledLayout;
  items: RuleItem[];
  busy: boolean;
  onSelect: (item: RuleItem) => void;
}) {
  const [more, setMore] = useState(false);
  const shown = more ? items : items.slice(0, FIRST_ITEMS);
  return (
    <div className="pl-2 py-1 space-y-1">
      <ol className="space-y-0.5" aria-label={label} aria-busy={busy}>
        {shown.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rank is the identity of a row
          <li key={`${item.label}-${i}`} className="flex items-center gap-2 text-xs">
            <button
              type="button"
              className="font-mono text-left flex-1 truncate hover:underline"
              title={describeKeys(compiled, item) ?? undefined}
              // A pair ending on a layer key opens what that key was pressed for.
              aria-haspopup={item.then?.length ? 'dialog' : undefined}
              onClick={() => onSelect(item)}
            >
              {item.label}
            </button>
            <span className="font-mono tabular-nums opacity-70">{formatItem(item)}</span>
          </li>
        ))}
      </ol>
      {items.length > FIRST_ITEMS && (
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMore(!more)}>
          {more ? 'Fewer' : `Show ${items.length}`}
        </button>
      )}
      <p className="text-[11px] opacity-60">
        Each with its share of what the number counts; a pair counts half on each of its keys.
      </p>
    </div>
  );
}
