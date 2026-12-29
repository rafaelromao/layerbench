import { useEffect, useId, useRef, useState } from 'react';
import {
  KeyStatsBody,
  KeyStatsExtra,
  type KeyStatsProps,
  keyStatsIdentity,
  keyStatsLayer,
} from './KeyStats.js';

/**
 * A key's numbers in a dialog, for a page with no room for them beside the key's editor. It opens as
 * it is drawn; its button, Escape or a tap beside it closes it, and so does an n-gram tapped, which
 * is outlined on the board the dialog covers.
 */
function KeyStatsDialog({
  onClose,
  onSelectItem,
  ...props
}: KeyStatsProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    close.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={titleId}
      // The board of what a layer key was pressed for is a dialog inside this one, and React hands
      // its closing up to here: only this one's own closes it.
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // The page under a modal dialog is out of reach: Escape in here closes the dialog, and must
      // not reach the key's editor, which it would close too.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="modal-box max-w-lg flex flex-col gap-3 max-sm:p-4">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2
            id={titleId}
            className="font-semibold text-base min-w-0 max-w-full [overflow-wrap:anywhere]"
          >
            Key metrics
            <span className="font-normal opacity-60">
              {' · '}
              <span className="font-mono">{keyStatsIdentity(props)}</span> on {keyStatsLayer(props)}
            </span>
          </h2>
          <KeyStatsExtra updating={props.updating} />
        </div>
        {/* The numbers scroll inside the popup, so the heading and Close stay in sight. */}
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          <KeyStatsBody
            {...props}
            onSelectItem={(selection) => {
              // Closed, rather than taken off the page, so that focus goes back to the button.
              dialog.current?.close();
              onSelectItem?.(selection);
            }}
          />
        </div>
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

/** The button of a key's numbers, for the right of the Summary's heading, and the dialog it opens. */
export function KeyStatsButton(props: KeyStatsProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-xs btn-outline shrink-0 ml-auto"
        aria-haspopup="dialog"
        onClick={(e) => {
          // Closed, the dialog hands focus back to what had it, and Safari gives a button none for a
          // tap or a click.
          e.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        Key Numbers
      </button>
      {open && <KeyStatsDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
