import { useRef, useState } from 'react';
import { sharingSession, signIn, useGitHubSession } from '../auth/github-session.js';
import { toast } from '../state/toasts.js';
import type { ShareTarget, SnapshotReason } from '../url/share-decision.js';
import { type PublishOutcome, publishSnapshot } from '../url/snapshot-api.js';
import { openSnapshotTarget } from '../url/snapshot-target.js';

export const snapshotMessages: Record<Exclude<PublishOutcome['kind'], 'created'>, string> = {
  'sign-in': 'Sign in again to create a short link.',
  'account-quota': 'You have created ten links today. Try again tomorrow (UTC).',
  'rate-limited': 'Too many requests. Try again shortly.',
  blocked: 'Sharing is paused because the service reached its capacity.',
  rejected: 'The sharing service rejected this request. Create a new link later.',
  unavailable: 'Sharing is temporarily unavailable. Retry uses the same request.',
};

type Pending = { target: string; key: string; accountId: number };
/** Keys the user gave up on: a retry still waiting on sign-in must not send them. */
const abandonedKeys = new Set<string>();
const pendingStorageKey = 'layerbench.snapshot.pending';
let pendingInMemory: Pending | null = null;

function readPending(): Pending | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(pendingStorageKey) ?? 'null');
    if (
      value &&
      typeof value === 'object' &&
      'target' in value &&
      typeof value.target === 'string' &&
      'key' in value &&
      typeof value.key === 'string' &&
      'accountId' in value &&
      typeof value.accountId === 'number' &&
      Number.isSafeInteger(value.accountId) &&
      value.accountId > 0 &&
      /^\d+\.[0-9a-f-]{36}$/i.test(value.key)
    )
      return { target: value.target, key: value.key, accountId: value.accountId };
  } catch {
    // Storage can be unavailable; keep the retry in memory for this page.
  }
  return pendingInMemory;
}

function savePending(value: Pending | null) {
  pendingInMemory = value;
  try {
    if (value) sessionStorage.setItem(pendingStorageKey, JSON.stringify(value));
    else sessionStorage.removeItem(pendingStorageKey);
  } catch {
    // Keep the in-memory retry if storage is unavailable.
  }
}

const reasonText: Record<SnapshotReason, string> = {
  custom: 'This view includes a custom layout or rule set, so it has no public page.',
  settings: 'This view uses settings other than the defaults of a public page.',
  unpublished: 'The public page for this view is not published yet.',
};

/**
 * The one Share entry point. An unchanged public layout (or two) on every default is copied as its
 * public address at once; any other view opens the dialog, where its portable link is always at
 * hand and a stored link is made only after explicit consent.
 */
export function ShareButton({ createTarget }: { createTarget: () => Promise<ShareTarget | null> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const regularInput = useRef<HTMLInputElement>(null);
  const shortInput = useRef<HTMLInputElement>(null);
  const opening = useRef(0);
  const retry = useRef<Pending | null>(readPending());
  /** The attempt a conflict names: Abandon ends exactly this one. */
  const conflict = useRef<string | null>(null);
  const status = useGitHubSession((state) => state.status);
  const [regular, setRegular] = useState<string | null>(null);
  const [publicLink, setPublicLink] = useState<string | null>(null);
  const [reason, setReason] = useState<SnapshotReason | null>(null);
  const [consent, setConsent] = useState(false);
  const [sharing, setSharing] = useState(false);
  const publicInput = useRef<HTMLInputElement>(null);
  const [short, setShort] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [canAbandon, setCanAbandon] = useState(false);
  const enabled = import.meta.env.VITE_SNAPSHOT_SHARING_ENABLED === 'true';

  const open = async () => {
    const capture = ++opening.current;
    setSharing(true);
    let target: ShareTarget | null;
    try {
      target = await createTarget();
    } catch (e) {
      if (capture === opening.current) {
        toast.error(e instanceof Error ? e.message : 'This view cannot be shared.');
        setSharing(false);
      }
      return;
    }
    if (capture !== opening.current) return;
    setSharing(false);
    if (!target) {
      toast.error('The view changed. Try sharing again.');
      return;
    }
    setRegular(null);
    setShort(null);
    setError(null);
    setNeedsSignIn(false);
    setCanAbandon(false);
    setConsent(false);
    setPublicLink(null);
    setReason(null);
    retry.current = readPending();
    if (target.decision.kind === 'public') {
      const url = target.decision.url;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(url);
        toast.info('Copied the public link. It follows the current public version.');
        return;
      } catch {
        setPublicLink(url);
        dialog.current?.showModal();
        return;
      }
    }
    setReason(target.decision.reason);
    setRegular(target.portable);
    dialog.current?.showModal();
  };

  const publish = async () => {
    if (!regular || busy || !consent) return;
    const requested = retry.current;
    setBusy(true);
    setError(null);
    try {
      const current = (await createTarget())?.portable ?? null;
      if (current !== regular || !current)
        throw new Error('The view changed. Close and open sharing again.');
      const address = new URL(current);
      const base = new URL(import.meta.env.BASE_URL, location.origin);
      if (address.origin !== location.origin || !address.pathname.startsWith(base.pathname))
        throw new Error('This link is not on this LayerBench site.');
      const target = `/${address.pathname.slice(base.pathname.length)}${address.search}${address.hash}`;
      retry.current = requested;
      if (
        retry.current &&
        Date.now() - Number(retry.current.key.split('.')[0]) > 48 * 60 * 60 * 1000
      ) {
        retry.current = null;
        if (readPending()?.key === requested?.key) savePending(null);
        throw new Error(
          'The previous request may have succeeded, but its retry expired. Create a new short link only if you want another one.',
        );
      }
      if (retry.current && retry.current.target !== target) {
        conflict.current = retry.current.key;
        setCanAbandon(true);
        throw new Error(
          'The earlier request may have succeeded. Reopen the original view to retry it, or abandon that retry to share this view.',
        );
      }
      if (target.length > 48 * 1024)
        throw new Error(
          'This snapshot is too large for a short link. Copy the regular link instead.',
        );
      const checked = await openSnapshotTarget(target, location.origin);
      if (!checked.ok) throw new Error(checked.error);
      const session = await sharingSession();
      if (session.kind === 'sign-in') {
        setNeedsSignIn(true);
        throw new Error(snapshotMessages['sign-in']);
      }
      if (session.kind === 'unavailable') throw new Error(snapshotMessages.unavailable);
      const existing = readPending();
      if (
        (requested && (requested.target !== target || requested.accountId !== session.accountId)) ||
        (existing &&
          (existing.target !== target ||
            existing.accountId !== session.accountId ||
            (requested && existing.key !== requested.key)))
      ) {
        conflict.current = (existing ?? requested)?.key ?? null;
        setCanAbandon(true);
        throw new Error(
          'The earlier request may have succeeded under another view or account. Return to it, or abandon that retry.',
        );
      }
      if (requested && abandonedKeys.has(requested.key))
        throw new Error('That retry was abandoned. Share again to create a new short link.');
      const pending = requested ??
        existing ?? {
          target,
          key: `${Date.now()}.${crypto.randomUUID()}`,
          accountId: session.accountId,
        };
      retry.current = pending;
      if (!requested || existing?.key === requested.key) savePending(pending);
      const result = await publishSnapshot(
        import.meta.env.VITE_AUTH_ORIGIN ?? '',
        session.session,
        pending.target,
        pending.key,
      );
      if (result.kind === 'created') {
        const url = new URL(import.meta.env.BASE_URL, location.origin);
        url.searchParams.set('share', result.id);
        setShort(url.href);
        if (readPending()?.key === pending.key) {
          retry.current = null;
          savePending(null);
        }
      } else {
        setError(snapshotMessages[result.kind]);
        if (result.kind === 'sign-in') setNeedsSignIn(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create a short link.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (value: string, input: HTMLInputElement | null) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      toast.info('Copied the link');
    } catch {
      input?.focus();
      input?.select();
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline shrink-0 max-sm:px-1"
        aria-label={sharing ? 'Preparing share link' : 'Share link'}
        aria-busy={sharing}
        disabled={sharing}
        title="Copy a share link"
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
                The regular link below holds this exact view and needs no account. A stored link is
                for this specific view, while a public link follows the current public version.
              </p>
              <p>
                Stored links are public and unlisted: anyone with the link can open them. They are
                not for private information, and inactive links are removed monthly after a year.
              </p>
            </>
          )}
          {regular && (
            <div>
              <label>
                Regular link
                <input
                  ref={regularInput}
                  aria-label="Regular link"
                  className="input input-bordered w-full"
                  value={regular}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copy(regular, regularInput.current)}
              >
                Copy regular link
              </button>
            </div>
          )}
          {short && (
            <div>
              <label>
                Short link
                <input
                  ref={shortInput}
                  aria-label="Short link to copy"
                  className="input input-bordered w-full"
                  value={short}
                  readOnly
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copy(short, shortInput.current)}
              >
                Copy short link
              </button>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {regular && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              I agree to publish this view as a public, unlisted stored link
            </label>
          )}
          {canAbandon && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const key = conflict.current;
                conflict.current = null;
                if (key) {
                  abandonedKeys.add(key);
                  if (readPending()?.key === key) savePending(null);
                }
                retry.current = readPending();
                setCanAbandon(false);
                setError(null);
              }}
            >
              Abandon previous retry
            </button>
          )}
          {!regular ? null : !enabled || status === 'unavailable' ? (
            <p>Short links are unavailable on this site.</p>
          ) : status !== 'signed-in' || needsSignIn ? (
            <button type="button" className="btn btn-sm" onClick={() => void signIn()}>
              Sign in with GitHub
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!regular || busy || !!short || !consent}
              onClick={() => void publish()}
            >
              {busy ? 'Creating…' : retry.current ? 'Retry' : 'Create short link'}
            </button>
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
