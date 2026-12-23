import { explainRule, type Rule, type RuleSet } from '@layerbench/core';
import { useEffect, useId, useRef } from 'react';

/** The parts of an explanation, in the order every card's has them, by the name each goes under. */
const PARTS = [
  ['counts', 'What it counts'],
  ['number', 'The number'],
  ['fingers', 'The bars'],
] as const;

/**
 * What a metric's card shows, in a dialog: the same parts in the same order for every metric. It
 * opens as it is drawn; its button, Escape or a click beside it closes it.
 */
export function MetricHelp({
  name,
  rule,
  ruleSet,
  onClose,
}: {
  /** The metric's name, as its card has it. */
  name: string;
  rule: Rule;
  ruleSet: RuleSet;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    close.current?.focus();
  }, []);
  const words = explainRule(rule, ruleSet);
  return (
    <dialog ref={dialog} className="modal" aria-labelledby={titleId} onClose={onClose}>
      <div className="modal-box max-w-lg flex flex-col gap-3">
        <h2 id={titleId} className="font-semibold text-base">
          About {name}
        </h2>
        <dl className="space-y-2 text-sm">
          {PARTS.map(([part, title]) => (
            <div key={part}>
              <dt className="font-semibold">{title}</dt>
              <dd className="opacity-80">{words[part]}</dd>
            </div>
          ))}
        </dl>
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
  );
}
