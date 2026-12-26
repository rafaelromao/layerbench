import {
  type DoubledWay,
  type Edit,
  rulesOf,
  type ShiftWay,
  shiftWaysOffered,
} from '@layerbench/core';
import { useState } from 'react';
import type { ProducerDTO } from '../../engine/protocol.js';
import { Carousel, CarouselHint, Keycap, Slide } from './Carousel.js';
import type { PanelProps } from './panel-props.js';

/** One way of a typing path, as its row shows it. */
interface PathRow {
  id: string;
  label: string;
  enabled: boolean;
  /** Said where the cost goes: how many presses, or why the way is of no use here. */
  note?: string;
  /** Drawn like a code identifier: a producer's id, not a word. */
  mono?: boolean;
  title?: string;
  /** No key of the layout does this: the way stays in the list, dimmed and marked. */
  unavailable?: boolean;
  /** The one way on, which cannot be turned off. */
  locked?: boolean;
}

/**
 * The ways a character or a rule can be typed, a row each, in the order they are tried: a box to
 * turn it on or off, the order to drag or move with the arrows, and the way the analysis types it
 * marked, the first that is on and that some key gives.
 */
function PathList({
  scope,
  label,
  rows,
  used = rows.find((r) => r.enabled && !r.unavailable)?.id,
  dragging,
  setDragging,
  onToggle,
  onMove,
}: {
  /** Names the list among the others, so a drag cannot cross from one to another. */
  scope: string;
  label?: string;
  rows: PathRow[];
  /** The way in use, when it is not the first that is on and that some key gives; null for none. */
  used?: string | null;
  dragging: string | null;
  setDragging: (at: string | null) => void;
  onToggle: (id: string) => void;
  onMove: (from: number, to: number) => void;
}) {
  return (
    <ol className="lb-path-list" aria-label={label}>
      {rows.map((row, i) => (
        <li
          key={row.id}
          aria-current={row.id === used ? 'true' : undefined}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', String(i));
            e.dataTransfer.effectAllowed = 'move';
            setDragging(`${scope}:${i}`);
          }}
          onDragEnd={() => setDragging(null)}
          onDragOver={(e) => {
            if (dragging?.startsWith(`${scope}:`)) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const from = Number(e.dataTransfer.getData('text/plain'));
            setDragging(null);
            if (Number.isInteger(from)) onMove(from, i);
          }}
          className={`lb-path-row ${row.id === used ? 'lb-path-first' : ''} ${
            row.enabled ? '' : 'opacity-40'
          } ${row.unavailable && row.enabled ? 'opacity-60' : ''} ${
            dragging === `${scope}:${i}` ? 'opacity-50' : ''
          }`}
        >
          <span aria-hidden="true" className="opacity-40">
            ⠿
          </span>
          <input
            type="checkbox"
            className="checkbox checkbox-xs"
            aria-label={`Use ${row.label}`}
            checked={row.enabled}
            disabled={row.locked}
            title={row.locked ? 'At least one way has to stay on' : undefined}
            onChange={() => onToggle(row.id)}
          />
          <span
            className={`${row.mono ? 'font-mono ' : ''}flex-1 min-w-0 truncate`}
            title={row.title ?? row.label}
          >
            {row.label}
          </span>
          {row.note && <span className="lb-path-cost">{row.note}</span>}
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-square"
            aria-label={`Move ${row.label} up`}
            disabled={i === 0}
            onClick={() => onMove(i, i - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-square"
            aria-label={`Move ${row.label} down`}
            disabled={i === rows.length - 1}
            onClick={() => onMove(i, i + 1)}
          >
            ↓
          </button>
        </li>
      ))}
    </ol>
  );
}

const SHIFT_LABELS: Record<ShiftWay, string> = { sk: 'Sticky (one-shot)', hold: 'Hold' };
const DOUBLED_LABELS: Record<DoubledWay, string> = {
  repeatKey: 'Repeat key',
  tapTwice: 'Tap twice',
};

/**
 * Typing paths: how a capital and a doubled letter are typed, and which producer wins when a symbol
 * can be typed more than one way. Each is a slide drawn on a key at its left, the ways it can be
 * typed beside it, in the order they are tried: the two rules for the whole layout first.
 */
export function PathsPanel({
  state,
  send,
  producers,
}: PanelProps & { producers: Record<string, ProducerDTO[]> }) {
  // Which row is in flight, as `list:index`, so a drag cannot cross from one list to another.
  const [dragging, setDragging] = useState<string | null>(null);

  const multi = Object.entries(producers)
    .filter(([symbol, list]) => symbol !== '' && list.length > 1)
    .sort(([a], [b]) => a.localeCompare(b));

  const pathsFor = (symbol: string) => {
    const declared = state.layout.typingPaths?.[symbol];
    if (declared && declared.length > 0) return declared;
    return (producers[symbol] ?? []).map((p) => ({ producer: p.id, enabled: true }));
  };

  /** Send the whole list back, with one entry moved from `from` to `to`. */
  const reorder = (symbol: string, from: number, to: number) => {
    const entries = [...pathsFor(symbol)];
    if (from === to || to < 0 || to >= entries.length) return;
    const [moved] = entries.splice(from, 1);
    entries.splice(to, 0, moved);
    send({ type: 'edit', edit: { kind: 'setTypingPath', symbol, entries } });
  };

  const toggle = (symbol: string, producer: string) => {
    const entries = pathsFor(symbol).map((e) =>
      e.producer === producer ? { ...e, enabled: !(e.enabled ?? true) } : e,
    );
    send({ type: 'edit', edit: { kind: 'setTypingPath', symbol, entries } });
  };

  const rules = rulesOf(state.layout);
  const shiftOffered = shiftWaysOffered(state.layout);
  // The repeat producers are the ones of the symbol ``; until they are read, every way is offered.
  const repeatOffered = Object.keys(producers).length === 0 || (producers['']?.length ?? 0) > 0;
  const rows = (
    list: readonly { way: string; enabled?: boolean }[],
    labels: Record<string, string>,
    offered: (way: string) => boolean,
  ): PathRow[] => {
    const on = list.filter((e) => e.enabled !== false);
    // The way that has to stay on is the last one that is on and that some key gives; with none that
    // a key gives, the last that is on at all.
    const usable = on.filter((e) => offered(e.way));
    const keep =
      usable.length > 0
        ? usable.length === 1
          ? usable[0].way
          : null
        : on.length === 1
          ? on[0].way
          : null;
    return list.map((e) => ({
      id: e.way,
      label: labels[e.way],
      enabled: e.enabled !== false,
      unavailable: !offered(e.way),
      note: offered(e.way) ? undefined : 'no key does this',
      locked: e.way === keep,
    }));
  };
  const shiftRows = rows(rules.shift, SHIFT_LABELS, (w) => shiftOffered.includes(w as ShiftWay));
  const doubledRows = rows(
    rules.doubledLetters,
    DOUBLED_LABELS,
    (w) => w !== 'repeatKey' || repeatOffered,
  );

  // Left alone, a layout that taps and holds Shift types a capital with the cheapest key that gives
  // it, held or tapped, so no way is the one in use; once the rule is declared, the first that is on
  // and that some key gives.
  const shiftUsed =
    state.layout.typingRules?.shift === undefined && shiftOffered.length > 1 ? null : undefined;
  // Left alone, a layout with a repeat key types a doubled letter by the repeat key where its layer
  // is reached directly, else by tapping twice, so no way is the one in use; once the rule is
  // declared, the first that is on and that some key gives.
  const doubledUsed =
    state.layout.typingRules?.doubledLetters === undefined &&
    doubledRows.some((r) => r.id === 'repeatKey' && r.enabled)
      ? null
      : undefined;

  /** Send the whole rule back, with a way turned on or off, or one moved from `from` to `to`. */
  const setRule = <R extends 'shift' | 'doubledLetters'>(
    rule: R,
    list: readonly { way: string; enabled?: boolean }[],
    change: (entries: { way: string; enabled?: boolean }[]) => void,
  ) => {
    const entries = list.map((e) => ({ way: e.way, enabled: e.enabled !== false }));
    change(entries);
    send({ type: 'edit', edit: { kind: 'setTypingRule', rule, entries } as Edit });
  };
  const moveWay =
    (rule: 'shift' | 'doubledLetters', list: readonly { way: string }[]) =>
    (from: number, to: number) => {
      if (from === to || to < 0 || to >= list.length) return;
      setRule(rule, list, (entries) => {
        const [moved] = entries.splice(from, 1);
        entries.splice(to, 0, moved);
      });
    };
  const toggleWay =
    (rule: 'shift' | 'doubledLetters', list: readonly { way: string }[]) => (way: string) =>
      setRule(rule, list, (entries) => {
        const e = entries.find((x) => x.way === way);
        if (e) e.enabled = !e.enabled;
      });

  return (
    <div className="space-y-2 min-w-0">
      <Carousel label="Typing paths">
        <Slide className="lb-path-slide">
          <Keycap as="h3" symbol="⇧" aria-label="Shift kind" />
          <div className="lb-path-body">
            <span className="lb-slide-title">Shift kind</span>
            <PathList
              scope="shift"
              label="Shift kind"
              rows={shiftRows}
              used={shiftUsed}
              dragging={dragging}
              setDragging={setDragging}
              onToggle={toggleWay('shift', rules.shift)}
              onMove={moveWay('shift', rules.shift)}
            />
            <span className="lb-path-hint">
              {shiftOffered.length === 0
                ? 'No key taps or holds Shift. A key that does makes this work.'
                : 'A capital: Shift tapped once, or held. Left alone, the cheapest key; set an order, and the first way that works.'}
            </span>
          </div>
        </Slide>
        <Slide className="lb-path-slide">
          <Keycap as="h3" symbol="aa" aria-label="Doubled letters" />
          <div className="lb-path-body">
            <span className="lb-slide-title">Doubled letters</span>
            <PathList
              scope="doubledLetters"
              label="Doubled letters"
              rows={doubledRows}
              used={doubledUsed}
              dragging={dragging}
              setDragging={setDragging}
              onToggle={toggleWay('doubledLetters', rules.doubledLetters)}
              onMove={moveWay('doubledLetters', rules.doubledLetters)}
            />
            <span className="lb-path-hint">
              A letter twice in a row. Left alone, the Repeat key where one key reaches it; set an
              order, and the first that works.
            </span>
          </div>
        </Slide>
        {multi.length === 0 && (
          <Slide className="lb-slide-wide text-xs">Every symbol has a single producer.</Slide>
        )}
        {multi.map(([symbol]) => (
          <Slide key={symbol} className="lb-path-slide">
            <Keycap as="h3" symbol={symbol === ' ' ? '␣' : symbol} />
            <PathList
              scope={symbol}
              rows={pathsFor(symbol).map((entry) => {
                const meta = producers[symbol]?.find((p) => p.id === entry.producer);
                const presses = meta ? `${meta.cost} ${meta.cost === 1 ? 'press' : 'presses'}` : '';
                return {
                  id: entry.producer,
                  label: entry.producer,
                  enabled: entry.enabled ?? true,
                  note: presses || undefined,
                  mono: true,
                  title: meta ? `${meta.kind} · ${entry.producer} · ${presses}` : entry.producer,
                };
              })}
              dragging={dragging}
              setDragging={setDragging}
              onToggle={(producer) => toggle(symbol, producer)}
              onMove={(from, to) => reorder(symbol, from, to)}
            />
          </Slide>
        ))}
      </Carousel>
      <CarouselHint>
        Left alone, a character is typed the cheapest way: the fewest physical keys pressed (each
        key of a combo counts), then fewer held layer keys and same-finger pairs, then the least
        effort. A dead key comes last. Drag an alternative or use the arrows to set an order, and
        that order is tried instead.
      </CarouselHint>
    </div>
  );
}
