import { Link } from '@tanstack/react-router';
import { safeErrorMessage } from '../auth/github-session.js';
import { REPOSITORY_URL } from '../contract/deployment.js';
import { Shell } from './Shell.js';

export function NotFoundScreen() {
  return (
    <section
      aria-labelledby="not-found-title"
      className="lb-route-screen card bg-base-100 p-4 sm:p-6"
    >
      <h1 id="not-found-title" className="text-2xl font-semibold">
        Page not found
      </h1>
      <p className="max-w-prose">
        We could not find that page. Check the address or return to the Library.
      </p>
      <Link to="/library" className="btn btn-primary mt-2 self-start">
        Back to the Library
      </Link>
    </section>
  );
}

/** A public layout address that no layout answers to: removed, never published, or unreadable. */
export function PublicLayoutNotFound({
  reason,
  name,
}: {
  reason: 'not-found' | 'unavailable' | 'invalid';
  name: string;
}) {
  const title =
    reason === 'unavailable'
      ? 'Layouts are temporarily unavailable'
      : reason === 'invalid'
        ? 'Invalid layout link'
        : 'Layout not found';
  return (
    <section
      aria-labelledby="public-not-found-title"
      className="lb-route-screen card bg-base-100 p-4 sm:p-6"
    >
      <h1 id="public-not-found-title" className="text-2xl font-semibold">
        {title}
      </h1>
      <p className="max-w-prose [overflow-wrap:anywhere]">
        {reason === 'unavailable'
          ? 'The community layouts could not be read just now. Please try this link again later.'
          : reason === 'invalid'
            ? 'Check the link and try again.'
            : `No layout is published as ${name}. It may have been removed or renamed.`}
      </p>
      {reason === 'unavailable' && (
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      )}
      <Link to="/library" className="btn btn-primary mt-2 self-start">
        Back to the Library
      </Link>
    </section>
  );
}

export function RouteLoadingScreen() {
  return (
    <p role="status" className="lb-route-screen card bg-base-100 p-4 sm:p-6">
      Loading view…
    </p>
  );
}

export function RouteErrorScreen({ error }: { error: unknown }) {
  return (
    <Shell>
      <section
        aria-labelledby="route-error-title"
        className="lb-route-screen card bg-base-100 p-4 sm:p-6"
      >
        <h1 id="route-error-title" className="text-2xl font-semibold">
          This page could not be loaded
        </h1>
        <p>Something went wrong while loading this view.</p>
        <p className="lb-route-error-message" role="alert">
          {safeErrorMessage(error)}
        </p>
        <div className="flex min-w-0 flex-wrap gap-2 pt-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
          <Link to="/library" className="btn btn-outline">
            Back to the Library
          </Link>
          <a
            className="btn btn-outline"
            href={`${REPOSITORY_URL}/issues/new`}
            target="_blank"
            rel="noreferrer"
          >
            Open an issue
          </a>
        </div>
      </section>
    </Shell>
  );
}
