import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { track } from '../analytics/client.js';
import { signIn, useGitHubSession } from '../auth/github-session.js';
import { MAX_STORED_TARGET_CHARS } from '../contract/share-contract.js';
import { toast } from '../state/toasts.js';
import { type SharePublication, sharePublication } from './publication.js';

export function useShortLinksAvailable() {
  const status = useGitHubSession((session) => session.status);
  return import.meta.env.VITE_SNAPSHOT_SHARING_ENABLED === 'true' && status !== 'unavailable';
}

/** Copy a link, or select it for the person to copy by hand where the clipboard is not there. */
export async function copyLink(value: string, input: HTMLInputElement | null) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(value);
    toast.info('Copied the link');
    return true;
  } catch {
    track('operation_failed', { operation: 'share', category: 'unavailable' });
    input?.focus();
    input?.select();
    return false;
  }
}

/**
 * Making a short link for one target, the same wherever it is asked: the consent to publish it, the
 * sign-in it needs, the retry of an earlier attempt, and what went wrong. It makes nothing until the
 * person presses the button, with consent given, and shows any existing short link
 * for the same target as it is, with no request.
 */
export function ShortLinkControl({
  target,
  publication = sharePublication,
}: {
  /** The canonical path of what is shared, `ShareOffer.path`: the identity of its link. */
  target: string;
  publication?: SharePublication;
}) {
  const state = useSyncExternalStore(publication.subscribe, publication.getSnapshot);
  const status = useGitHubSession((session) => session.status);
  const input = useRef<HTMLInputElement>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [attempt, setAttempt] = useState<string | null>(null);
  const enabled = useShortLinksAvailable();
  const short = publication.linkFor(target);
  const busy = state.sending.includes(target);
  // A slow response must not move focus away from Image.
  useEffect(() => {
    if (short && !input.current?.closest('[hidden]')) input.current?.focus();
  }, [short]);

  if (target.length > MAX_STORED_TARGET_CHARS)
    return <p role="status">These layouts are too large for a short link.</p>;

  const publish = async () => {
    if (!consent || busy || short) return;
    setError(null);
    setAttempt(null);
    const result = await publication.publish(target);
    if (result.ok) return;
    track('operation_failed', { operation: 'share', category: 'unavailable' });
    setError(result.message);
    setNeedsSignIn(result.kind === 'sign-in');
    setAttempt(result.attempt ?? null);
  };

  return (
    <>
      {short && (
        <div>
          <label>
            Short link
            <input
              ref={input}
              aria-label="Short link to copy"
              className="input input-bordered w-full"
              value={short}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyLink(short, input.current)}
          >
            Copy short link
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!short && enabled && status === 'signed-in' && !needsSignIn && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          I agree to publish this view. Anyone with the link can open it.
        </label>
      )}
      {attempt && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            publication.abandon(attempt);
            setAttempt(null);
            setError(null);
          }}
        >
          Abandon previous retry
        </button>
      )}
      {short ? null : !enabled ? (
        <p>Short links are unavailable on this site.</p>
      ) : status !== 'signed-in' || needsSignIn ? (
        <button type="button" className="btn btn-sm" onClick={() => void signIn()}>
          Sign in with GitHub
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy || !consent}
          onClick={() => void publish()}
        >
          {busy ? 'Creating…' : state.pending !== null ? 'Retry' : 'Create short link'}
        </button>
      )}
    </>
  );
}
