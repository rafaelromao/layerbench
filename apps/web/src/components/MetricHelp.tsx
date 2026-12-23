import type { Rule, RuleSet } from '@layerbench/core';
import { explainRule, type RuleExplanation } from '@layerbench/core/explain';
import { useEffect, useId, useRef } from 'react';
import { HELP } from '../guide/help.js';
import { HelpWord } from './HelpLink.js';

/** Which of the things a card may draw it draws. */
export interface CardParts {
  badge: boolean;
  fingers: boolean;
  /** Bars of rows, columns or layers, in place of the fingers'. */
  breakdownBars: boolean;
  hands: boolean;
  /** A breakdown written out as numbers, where there are no bars. */
  breakdownNumbers: boolean;
  list: boolean;
}

/**
 * The parts of an explanation, in the order every metric's has them: the name each goes under, and
 * what the card has to draw for it to be said.
 */
const PARTS: readonly [keyof RuleExplanation, title: string, needs?: keyof CardParts][] = [
  ['counts', 'What it counts'],
  ['number', 'The number'],
  ['badge', 'The badge', 'badge'],
  ['fingers', 'The bars', 'fingers'],
  ['breakdown', 'The bars', 'breakdownBars'],
  ['hands', 'L and R', 'hands'],
  ['breakdown', 'The numbers under it', 'breakdownNumbers'],
  ['list', 'The list', 'list'],
];

/**
 * What a metric's card shows, in a dialog: the same parts in the same order for every metric. It
 * opens as it is drawn; its button, Escape or a click beside it closes it.
 */
export function MetricHelp({
  name,
  rule,
  ruleSet,
  drawn,
  onClose,
}: {
  /** The metric's name, as its card has it. */
  name: string;
  rule: Rule;
  ruleSet: RuleSet;
  /** What the card draws, and so what there is to explain. */
  drawn: CardParts;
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
  const said = PARTS.filter(([part, , needs]) => words[part] && (!needs || drawn[needs]));
  return (
    <dialog ref={dialog} className="modal" aria-labelledby={titleId} onClose={onClose}>
      <div className="modal-box max-w-lg flex flex-col gap-3">
        <h2 id={titleId} className="font-semibold text-base">
          About {name}
        </h2>
        <dl className="space-y-2 text-sm">
          {said.map(([part, title]) => (
            <div key={title}>
              <dt className="font-semibold">{title}</dt>
              <dd className="opacity-80">{words[part]}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs">
          <HelpWord help={HELP.cardParts} word="Reading a card, in the guide" className="link" />
        </p>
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
