import type { KeyboardEvent, ReactNode } from 'react';

/** The name in a navigator's slot: centred, and shortened rather than covering the arrows. */
export const STEP_NAME = 'min-w-0 max-w-full truncate text-sm font-medium';

/**
 * One of several things shown at a time: ‹ and › step through them, with the name of the one shown
 * between and, under it, a counter that says where it is. Arrow keys step too. One alone has its name
 * and nothing else. They do not wrap round: the first has nothing before it.
 */
export function StepNav({
  label,
  what,
  at,
  count,
  onStep,
  large = false,
  slotClass = 'w-40',
  slotTestId,
  className = '',
  children,
}: {
  /** What the navigator is called. */
  label: string;
  /** What it steps through, in its buttons' names: "Previous layer". */
  what: string;
  at: number;
  count: number;
  /** Told -1 or 1, and only when there is one that way. */
  onStep: (delta: 1 | -1) => void;
  /** Arrows of a dialog's size rather than a board's. */
  large?: boolean;
  /**
   * The width of the name's slot, the same whatever the name, so the arrows stay where they are and
   * a second click lands on the same spot; a page cannot move the pointer to follow them.
   */
  slotClass?: string;
  slotTestId?: string;
  className?: string;
  /** The name of the one shown. */
  children: ReactNode;
}) {
  const many = count > 1;
  const step = (delta: 1 | -1) => {
    if (at + delta >= 0 && at + delta < count) onStep(delta);
  };
  const arrow = (delta: 1 | -1, text: string, name: string) => {
    const edge = at + delta < 0 || at + delta >= count;
    return (
      // Not `disabled`: a button that is focused when it dies takes the keyboard with it.
      <button
        type="button"
        aria-label={name}
        aria-disabled={edge}
        className={`btn btn-ghost ${large ? 'btn-sm btn-square text-lg' : 'btn-xs'} ${edge ? 'opacity-30' : ''}`}
        onClick={() => step(delta)}
      >
        {text}
      </button>
    );
  };

  return (
    <fieldset
      aria-label={label}
      className={`flex min-w-0 items-center gap-1 ${className}`}
      onKeyDown={(e: KeyboardEvent<HTMLFieldSetElement>) => {
        // A field being typed in keeps its arrow keys.
        if (!many || e.target instanceof HTMLInputElement) return;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          step(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          step(-1);
        }
      }}
    >
      {many && arrow(-1, '‹', `Previous ${what}`)}
      {/* The counter sits under the name, so a long name and the arrows keep one line. */}
      <div
        data-testid={slotTestId}
        className={`flex min-w-0 max-w-full flex-col items-center leading-tight ${slotClass}`}
      >
        {children}
        {many && (
          <span className="text-xs tabular-nums opacity-60" aria-live="polite">
            {at + 1} / {count}
          </span>
        )}
      </div>
      {many && arrow(1, '›', `Next ${what}`)}
    </fieldset>
  );
}
