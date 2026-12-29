import { useEffect, useId, useRef, useState } from 'react';
import { track } from '../analytics/client.js';
import { createdLink } from '../analytics/sharing.js';
import { BAR_ICON_BUTTON, IconOrWords } from '../components/bar-button.js';
import { HelpLink } from '../components/HelpLink.js';
import { type ShareImage, ShareImagePanel } from '../export/ShareImagePanel.js';
import { HELP } from '../guide/help.js';
import { type FrozenLink, freezeLink } from '../sharing/link-choice.js';
import { copyLink, ShortLinkControl } from '../sharing/ShortLinkControl.js';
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

export interface ShareSource {
  loading?: boolean;
  createTarget: () => Promise<ShareOffer | null>;
  image?: () => ShareImage | null;
  imageError?: string | null;
  waiting?: string;
  /** Layouts and layers that must still match if scoring finishes after opening. */
  view?: readonly unknown[];
}

interface Capture {
  link: Promise<FrozenLink>;
  image: ShareImage | null;
  view?: readonly unknown[];
}

export function ShareButton(source: ShareSource) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [capture, setCapture] = useState<Capture | null>(null);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={BAR_ICON_BUTTON}
        aria-label="Share"
        aria-haspopup="dialog"
        disabled={source.loading}
        title="Share this view"
        onClick={() =>
          setCapture({
            link: freezeLink(source.createTarget),
            image: source.image?.() ?? null,
            view: source.view,
          })
        }
      >
        <IconOrWords icon={SHARE}>Share</IconOrWords>
      </button>
      {capture && (
        <ShareDialog
          source={source}
          capture={capture}
          onClose={() => {
            setCapture(null);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}

function ShareDialog({
  source,
  capture,
  onClose,
}: {
  source: ShareSource;
  capture: Capture;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const regularInput = useRef<HTMLInputElement>(null);
  const linkTab = useRef<HTMLButtonElement>(null);
  const imageTab = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [result, setResult] = useState<FrozenLink | null>(null);
  const [showImage, setShowImage] = useState(false);
  const [visited, setVisited] = useState(false);
  const [image, setImage] = useState(capture.image);
  const changed = capture.view?.some((value, i) => value !== source.view?.[i]);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    linkTab.current?.focus();
    let active = true;
    capture.link.then((value) => {
      if (!active) return;
      if ('reason' in value) track('operation_failed', { operation: 'share', category: 'other' });
      setResult(value);
    });
    return () => {
      active = false;
    };
  }, [capture]);
  useEffect(() => {
    if (!image && !changed && source.image) setImage(source.image());
  }, [image, changed, source]);
  const offer = result && 'offer' in result ? result.offer : null;
  const isPublic = offer?.decision.kind === 'public';
  const url = offer?.decision.kind === 'public' ? offer.decision.url : offer?.link;
  function select(next: boolean) {
    setShowImage(next);
    if (next) setVisited(true);
    (next ? imageTab : linkTab).current?.focus();
  }
  const close = (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => dialog.current?.close()}>
      Close
    </button>
  );
  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={id}
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={showImage ? 'modal-box max-w-4xl space-y-3' : 'modal-box space-y-3'}>
        <div className="flex items-center gap-2">
          <h2 id={id} className="font-semibold text-base">
            Share
          </h2>
          <HelpLink help={showImage ? HELP.shareImage : HELP.shareLink} />
        </div>
        <div
          role="tablist"
          aria-label="Share as"
          className="tabs tabs-border"
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            select(e.key === 'End' || (e.key !== 'Home' && !showImage));
          }}
        >
          {['Link', 'Image'].map((label, i) => {
            const active = showImage === (i === 1);
            return (
              <button
                key={label}
                type="button"
                role="tab"
                ref={i === 1 ? imageTab : linkTab}
                id={id + label}
                aria-controls={`${id}${label}Panel`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                className={active ? 'tab tab-active' : 'tab'}
                onClick={() => select(i === 1)}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div
          role="tabpanel"
          id={`${id}LinkPanel`}
          aria-labelledby={`${id}Link`}
          hidden={showImage}
          className="space-y-3"
        >
          {!result && <p role="status">Preparing link…</p>}
          {!showImage && result && 'reason' in result && <p role="alert">{result.reason}</p>}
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
              {!isPublic && <ShortLinkControl target={offer.path} />}
            </>
          )}

          <div className="modal-action">{close}</div>
        </div>
        <div
          role="tabpanel"
          id={`${id}ImagePanel`}
          aria-labelledby={`${id}Image`}
          hidden={!showImage}
          className="space-y-3"
        >
          {visited && image ? (
            <ShareImagePanel image={image} link={result} onClose={() => dialog.current?.close()} />
          ) : (
            <>
              <p role="status">
                {changed
                  ? 'The view changed. Open Share again.'
                  : (source.imageError ?? source.waiting)}
              </p>
              <div className="modal-action">{close}</div>
            </>
          )}
        </div>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit">close</button>
      </form>
    </dialog>
  );
}
