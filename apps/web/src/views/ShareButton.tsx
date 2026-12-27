import { useRef, useState } from 'react';
import { track } from '../analytics/client.js';
import { createdLink } from '../analytics/sharing.js';
import { BAR_ICON_BUTTON, IconOrWords } from '../components/bar-button.js';
import { HelpLink } from '../components/HelpLink.js';
import { HELP } from '../guide/help.js';
import { reasonOf } from '../sharing/link-choice.js';
import { copyLink, ShortLinkControl } from '../sharing/ShortLinkControl.js';
import { toast } from '../state/toasts.js';
import type { ShareOffer } from '../url/share-offer.js';

/** The drawing of the joined dots Share shows on a phone. */
const SHARE = (
  <>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
  </>
);

export function ShareButton({ createTarget }: { createTarget: () => Promise<ShareOffer | null> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const regularInput = useRef<HTMLInputElement>(null);
  const opening = useRef(0);
  const [offer, setOffer] = useState<ShareOffer | null>(null);
  /** Each opening starts the short-link control afresh: consent is never carried over. */
  const [shown, setShown] = useState(0);
  const [sharing, setSharing] = useState(false);
  const isPublic = offer?.decision.kind === 'public';
  const url = offer?.decision.kind === 'public' ? offer.decision.url : offer?.link;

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
    setShown((count) => count + 1);
    setOffer(made);
    dialog.current?.showModal();
  };

  return (
    <>
      <button
        type="button"
        className={BAR_ICON_BUTTON}
        aria-label="Share"
        aria-busy={sharing}
        disabled={sharing}
        title="Share this view"
        onClick={() => void open()}
      >
        <IconOrWords icon={SHARE}>Share</IconOrWords>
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
          <div className="flex items-center gap-2">
            <h2 id="snapshot-share-title" className="font-semibold">
              Share
            </h2>
            <HelpLink help={HELP.shareLink} />
          </div>
          {offer && url && (
            <>
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">
                  {isPublic ? 'Public link' : 'Regular link'}
                  <input
                    ref={regularInput}
                    className="input input-bordered w-full"
                    value={url}
                    readOnly
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </label>
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    if (await copyLink(url, regularInput.current)) createdLink(offer.path);
                  }}
                >
                  Copy link
                </button>
              </div>
              {!isPublic && <ShortLinkControl key={shown} target={offer.path} />}
            </>
          )}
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
