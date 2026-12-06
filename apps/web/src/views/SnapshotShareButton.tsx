import { useRef, useState } from 'react';
import { sharingSession, signIn, useGitHubSession } from '../auth/github-session.js';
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

export function SnapshotShareButton({
  createTarget,
}: {
  createTarget: () => Promise<string | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const regularInput = useRef<HTMLInputElement>(null);
  const shortInput = useRef<HTMLInputElement>(null);
  const opening = useRef(0);
  const retry = useRef<Pending | null>(readPending());
  /** The attempt a conflict names: Abandon ends exactly this one. */
  const conflict = useRef<string | null>(null);
  const status = useGitHubSession((state) => state.status);
  const [regular, setRegular] = useState<string | null>(null);
  const [short, setShort] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [canAbandon, setCanAbandon] = useState(false);
  const enabled = import.meta.env.VITE_SNAPSHOT_SHARING_ENABLED === 'true';

  const open = async () => {
    const capture = ++opening.current;
    setRegular(null);
    setShort(null);
    setError(null);
    setNeedsSignIn(false);
    setCanAbandon(false);
    retry.current = readPending();
    dialog.current?.showModal();
    try {
      const target = await createTarget();
      if (capture !== opening.current) return;
      if (target) setRegular(target);
      else setError('The view changed. Close and open sharing again.');
    } catch (e) {
      if (capture !== opening.current) return;
      setError(e instanceof Error ? e.message : 'This view cannot be shared.');
    }
  };

  const publish = async () => {
    if (!regular || busy) return;
    const requested = retry.current;
    setBusy(true);
    setError(null);
    try {
      const current = await createTarget();
      if (current !== regular) throw new Error('The view changed. Close and open sharing again.');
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
        aria-label="Short link"
        title="Create a short link"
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
          <path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
          <path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1" />
        </svg>
        <span className="hidden sm:inline">Short link</span>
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
            Share a snapshot
          </h2>
          <p>
            Anyone with the link can open it. Links are public and unlisted, not for private
            information. Inactive links are removed monthly after a year.
          </p>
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
          {!enabled || status === 'unavailable' ? (
            <p>Short links are unavailable on this site.</p>
          ) : status !== 'signed-in' || needsSignIn ? (
            <button type="button" className="btn btn-sm" onClick={() => void signIn()}>
              Sign in with GitHub
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!regular || busy || !!short}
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
