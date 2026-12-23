import { useRef, useState } from 'react';
import { track } from '../analytics/client.js';
import { createdLink } from '../analytics/sharing.js';
import { reasonOf } from '../sharing/link-choice.js';
import { copyLink, ShortLinkControl } from '../sharing/ShortLinkControl.js';
import { toast } from '../state/toasts.js';
import type { LongLinkReason } from '../url/share-decision.js';
import type { ShareOffer } from '../url/share-offer.js';

const reasonText: Record<LongLinkReason, string> = {
  custom: 'This view includes a custom or edited layout, so it has no public page.',
  layer: 'This view shows a layer other than the first, which a public page does not open on.',
  unpublished: 'The public page for this view is not published yet.',
};

/**
 * The one Share entry point. An unchanged public layout (or two) on its first layer is copied as its
 * public address at once; any other view opens the dialog, where its regular link is always at
 * hand and a short link is made only after explicit consent.
 */
export function ShareButton({ createTarget }: { createTarget: () => Promise<ShareOffer | null> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const regularInput = useRef<HTMLInputElement>(null);
  const opening = useRef(0);
  const [offer, setOffer] = useState<ShareOffer | null>(null);
  /** Each opening starts the short-link control afresh: consent is never carried over. */
  const [shown, setShown] = useState(0);
  const [publicLink, setPublicLink] = useState<string | null>(null);
  const [reason, setReason] = useState<LongLinkReason | null>(null);
  const [sharing, setSharing] = useState(false);
  const publicInput = useRef<HTMLInputElement>(null);

  const open = async () => {
    const capture = ++opening.current;
    setSharing(true);
    let made: ShareOffer | null;
    try {
      made = await createTarget();
    } catch (e) {
      if (capture === opening.current) {
        track('operation_failed', { operation: 'share', category: 'other' });
        toast.error(reasonOf(e));
        setSharing(false);
      }
      return;
    }
    if (capture !== opening.current) return;
    setSharing(false);
    if (!made) {
      toast.error('The view changed. Try sharing again.');
      return;
    }
    setOffer(null);
    setPublicLink(null);
    setReason(null);
    setShown((count) => count + 1);
    if (made.decision.kind === 'public') {
      const url = made.decision.url;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(url);
        createdLink(made.path);
        toast.info('Copied the public link. It follows the current public version.');
        return;
      } catch {
        track('operation_failed', { operation: 'share', category: 'unavailable' });
        setPublicLink(url);
        dialog.current?.showModal();
        return;
      }
    }
    setReason(made.decision.reason);
    setOffer(made);
    dialog.current?.showModal();
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline shrink-0 max-sm:px-1"
        aria-label={sharing ? 'Preparing share link' : 'Share link'}
        aria-busy={sharing}
        disabled={sharing}
        title="Copy a link to these layouts"
        onClick={() => void open()}
      >
        <svg
          aria-hidden="true"
          className="size-4 sm:hidden"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4" />
        </svg>
        <span className="hidden sm:inline">{sharing ? 'Copying…' : 'Share link'}</span>
      </button>
      <dialog
        ref={dialog}
        className="modal"
        aria-labelledby="snapshot-share-title"
        onClose={() => {
          opening.current++;
        }}
      >
        <div className="modal-box space-y-3">
          <h2 id="snapshot-share-title" className="font-semibold">
            Share this view
          </h2>
          {publicLink && (
            <div>
              <label>
                Public link
                <input
                  ref={publicInput}
                  aria-label="Public link to copy manually"
                  className="input input-bordered w-full"
                  value={publicLink}
                  readOnly
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <p className="text-xs opacity-70">
                Copy it to share. The public link follows the current public version.
              </p>
            </div>
          )}
          {reason && (
            <>
              <p>{reasonText[reason]}</p>
              <p>
                The regular link below holds the layouts as they are now, and the layer each shows,
                and needs no account. A short link is for those exact layouts, while a public link
                follows the current public version.
              </p>
              <p>
                Short links are public and unlisted: anyone with the link can open them. They are
                not for private information, and inactive links are removed monthly after a year.
              </p>
            </>
          )}
          {offer && (
            <div>
              <label>
                Regular link
                <input
                  ref={regularInput}
                  aria-label="Regular link"
                  className="input input-bordered w-full"
                  value={offer.link}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  if (await copyLink(offer.link, regularInput.current)) createdLink(offer.path);
                }}
              >
                Copy regular link
              </button>
            </div>
          )}
          {offer && <ShortLinkControl key={shown} target={offer.path} />}
          <div className="modal-action">
            <button
              type="button"
              className="btn"
              onClick={() => {
                opening.current++;
                dialog.current?.close();
              }}
            >
              Close
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
