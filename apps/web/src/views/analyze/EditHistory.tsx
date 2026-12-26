import type { ReactNode } from 'react';
import { charLabel } from '../edit/tray.js';
import type { NumbersChange } from './last-change.js';

/** Undo and Redo, one place for each width: beside the board at a desk, in the Summary on a phone. */
export function UndoRedo({
  canUndo,
  canRedo,
  onUndo,
}: {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: (redo: boolean) => void;
}) {
  return (
    <div className="join shrink-0 ml-auto">
      <button
        type="button"
        className="btn btn-sm btn-ghost join-item"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => onUndo(false)}
      >
        ↶
      </button>
      <button
        type="button"
        className="btn btn-sm btn-ghost join-item"
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={() => onUndo(true)}
      >
        ↷
      </button>
    </div>
  );
}

/** Characters listed in the change before the rest are counted. */
const LISTED = 6;

function characters(symbols: string[]): ReactNode {
  const more = symbols.length - LISTED;
  return (
    <>
      <span className="font-mono">{symbols.slice(0, LISTED).map(charLabel).join(' ')}</span>
      {more > 0 && ` and ${more} more`}
    </>
  );
}

/**
 * What the last edit did, in a line: Effort and SFB before and after, and what the layout types no
 * more or types now. In plain text, not coloured as better or worse: the numbers can fall because
 * the words of a letter lost are left out of them, which the line says beside them.
 */
export function LastChange({
  change,
  estimate,
  updating,
  none = null,
}: {
  change: NumbersChange | null;
  /** The numbers after a swap are an estimate until its analysis lands. */
  estimate: boolean;
  /** The analysis of the edit just made is running: what is known is of the one before. */
  updating: boolean;
  /** What to say before any edit. */
  none?: ReactNode;
}) {
  if (updating && !estimate) return <p className="text-xs opacity-70">Updating the numbers…</p>;
  if (!change) return none;
  const { numbers, lost, gained } = change;
  return (
    <p className="lb-last-change text-xs">
      <span className="opacity-70">{estimate ? 'Last change, estimated:' : 'Last change:'}</span>
      {numbers.length === 0 && <span>Effort and SFB as before</span>}
      {numbers.map((n) => (
        <span key={n.id}>
          {n.label}{' '}
          <span className="font-mono">
            {n.from} <span aria-hidden="true">→</span>
            <span className="sr-only">to</span> <strong>{n.to}</strong>
          </span>
        </span>
      ))}
      {lost.length > 0 && <span>no longer types {characters(lost)}</span>}
      {gained.length > 0 && <span>now types {characters(gained)}</span>}
    </p>
  );
}
