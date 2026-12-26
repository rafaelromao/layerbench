import { createdLink } from '../analytics/sharing.js';
import { sharingSession } from '../auth/github-session.js';
import { MAX_STORED_TARGET_CHARS, parseShareTarget } from '../contract/share-contract.js';
import { verifyShareTarget } from '../url/share-link.js';
import { type PublishOutcome, publishSnapshot } from '../url/snapshot-api.js';

export type SharingSession =
  | { kind: 'ready'; session: string; accountId: number }
  | { kind: 'sign-in' }
  | { kind: 'unavailable' };

/** What a publication needs from outside. Each has a default; tests give their own. */
export interface PublicationDeps {
  session: () => Promise<SharingSession>;
  transport: (session: string, target: string, key: string) => Promise<PublishOutcome>;
  storage: () => Storage | null;
  now: () => number;
  uuid: () => string;
  /** The address a short link with this id opens at. */
  linkOf: (id: string) => string;
}

/** Why a publication did not make a link. Most are the Worker's answers; the rest are decided here. */
export type PublishFailure =
  | Exclude<PublishOutcome['kind'], 'created'>
  | 'conflict'
  | 'expired'
  | 'abandoned'
  | 'too-large'
  | 'invalid';

/** What a person is told for each answer the Worker gives, the same whichever flow asked. */
export const MESSAGES: Record<Exclude<PublishOutcome['kind'], 'created'>, string> = {
  'sign-in': 'Sign in again to create a short link.',
  'account-quota': 'You have created ten links today. Try again tomorrow (UTC).',
  'daily-limit':
    'The service has reached today’s limit of new short links. Try again tomorrow (UTC).',
  'rate-limited': 'Too many requests. Try again shortly.',
  blocked: 'Sharing is paused because the service reached its capacity.',
  rejected: 'The sharing service rejected this request. Create a new link later.',
  unavailable: 'Sharing is temporarily unavailable. Retry uses the same request.',
};

export type PublishResult =
  | { ok: true; url: string }
  | {
      ok: false;
      kind: PublishFailure;
      message: string;
      /** The earlier attempt that is in the way: `abandon` ends exactly this one. */
      attempt?: string;
    };

/** One request that may have reached the Worker: kept, with its key, until it is known not to. */
interface Attempt {
  target: string;
  key: string;
  accountId: number;
}

/** What a view of the service shows: its stable value changes only when one of these does. */
export interface PublicationSnapshot {
  /** The targets a request is out for. */
  sending: readonly string[];
  /** The target of the attempt kept for a retry, if any. */
  pending: string | null;
}

const SLOT = 'layerbench.snapshot.pending';

/**
 * How long an attempt may be retried with its key. The Worker refuses a key older than two days;
 * stopping an hour short leaves the request's trip to land inside that.
 */
export const RETRY_WINDOW_MS = 47 * 60 * 60 * 1000;

/** How many made links one page remembers: the oldest goes first. A link is public and cheap to find again. */
export const MAX_LINKS = 32;

function defaults(): PublicationDeps {
  return {
    session: () => sharingSession(),
    transport: (session, target, key) =>
      publishSnapshot(import.meta.env.VITE_AUTH_ORIGIN ?? '', session, target, key),
    storage: () => {
      try {
        return sessionStorage;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    uuid: () => crypto.randomUUID(),
    linkOf: (id) => {
      const url = new URL(import.meta.env.BASE_URL, location.origin);
      url.searchParams.set('share', id);
      return url.href;
    },
  };
}

/**
 * The one place a short link is made. Share and Export both ask it, by the exact canonical target
 * (`ShareOffer.path`), so a link made for one is the other's too.
 */
export function createSharePublication(overrides: Partial<PublicationDeps> = {}) {
  const deps = { ...defaults(), ...overrides };
  const links = new Map<string, string>();
  const requests = new Map<string, Promise<PublishResult>>();
  /** The target each request in `requests` is out for, by its key. */
  const sending = new Map<string, string>();
  let memory: Attempt | null = null;
  const listeners = new Set<() => void>();
  /** Seeded from the stored attempt, so a reload shows the retry it left, not a fresh start. */
  let snapshot: PublicationSnapshot = { sending: [], pending: readSlot()?.target ?? null };

  /** A new snapshot, and the views that watch it told, whenever what they show may have changed. */
  function changed() {
    snapshot = { sending: [...sending.values()], pending: readSlot()?.target ?? null };
    for (const listener of [...listeners]) listener();
  }

  function readSlot(): Attempt | null {
    try {
      const value: unknown = JSON.parse(deps.storage()?.getItem(SLOT) ?? 'null');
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
        /^\d+\.[0-9a-f-]{36}$/i.test(value.key) &&
        // A pending request whose target is not a valid share is not one to retry.
        parseShareTarget(value.target).ok
      )
        return { target: value.target, key: value.key, accountId: value.accountId };
    } catch {
      // Storage can be unavailable; the attempt is kept in memory for this page.
    }
    return memory;
  }

  function writeSlot(attempt: Attempt | null) {
    memory = attempt;
    try {
      if (attempt) deps.storage()?.setItem(SLOT, JSON.stringify(attempt));
      else deps.storage()?.removeItem(SLOT);
    } catch {
      // Keep the in-memory attempt if storage is unavailable.
    }
    changed();
  }

  /** End an attempt, unless a newer one has taken the slot since. */
  function end(key: string) {
    if (readSlot()?.key === key) writeSlot(null);
  }

  const failure = (
    kind: PublishFailure,
    message: string,
    attempt?: string,
  ): Extract<PublishResult, { ok: false }> => ({ ok: false, kind, message, attempt });

  /** An earlier attempt that is past its window, or for another target or account, is in the way. */
  function inTheWay(slot: Attempt, target: string, accountId: number | null) {
    if (deps.now() - Number(slot.key.split('.')[0]) > RETRY_WINDOW_MS) {
      end(slot.key);
      return failure(
        'expired',
        'The previous request may have succeeded, but its retry expired. Create a new short link only if you want another one.',
      );
    }
    if (slot.target !== target || (accountId !== null && slot.accountId !== accountId))
      return failure(
        'conflict',
        'The earlier request may have succeeded under another view or account. Return to it, or abandon that retry.',
        slot.key,
      );
    return null;
  }

  function remember(target: string, url: string) {
    links.delete(target);
    links.set(target, url);
    for (const oldest of links.keys()) {
      if (links.size <= MAX_LINKS) break;
      links.delete(oldest);
    }
    changed();
  }

  async function send(attempt: Attempt, session: string): Promise<PublishResult> {
    let outcome: PublishOutcome;
    try {
      outcome = await deps.transport(session, attempt.target, attempt.key);
    } catch {
      // The request may have left: it is no answer, and the attempt keeps its key for a retry.
      return failure('unavailable', MESSAGES.unavailable);
    }
    if (outcome.kind !== 'created') {
      // The Worker looks a key up before it counts either quota: over one, this key made nothing.
      if (outcome.kind === 'account-quota' || outcome.kind === 'daily-limit') end(attempt.key);
      return failure(outcome.kind, MESSAGES[outcome.kind]);
    }
    const url = deps.linkOf(outcome.id);
    remember(attempt.target, url);
    createdLink(attempt.target);
    end(attempt.key);
    return { ok: true, url };
  }

  return {
    /** The short link already made for this exact target, if any. */
    linkFor(target: string): string | null {
      return links.get(target) ?? null;
    },

    /** Make the short link for a target, once. Only an explicit user action calls this. */
    async publish(target: string): Promise<PublishResult> {
      const known = links.get(target);
      if (known) return { ok: true, url: known };
      const requested = readSlot();
      const early = requested && inTheWay(requested, target, null);
      if (early) return early;
      if (target.length > MAX_STORED_TARGET_CHARS)
        return failure('too-large', 'These layouts are too large for a short link.');
      let session: SharingSession;
      try {
        const checked = await verifyShareTarget(target);
        if (!checked.ok) return failure('invalid', checked.error);
        session = await deps.session();
      } catch {
        // Nothing has been sent yet: no key is taken, and a later try starts afresh.
        return failure('unavailable', MESSAGES.unavailable);
      }
      if (session.kind === 'sign-in') return failure('sign-in', MESSAGES['sign-in']);
      if (session.kind === 'unavailable') return failure('unavailable', MESSAGES.unavailable);
      // Everything above waited: look again, and decide with no await before the slot is taken.
      const settled = links.get(target);
      if (settled) return { ok: true, url: settled };
      const existing = readSlot();
      if (requested && existing?.key !== requested.key)
        return existing
          ? failure('conflict', 'A newer request is in the way.', existing.key)
          : failure(
              'abandoned',
              'That retry was abandoned. Share again to create a new short link.',
            );
      if (existing) {
        const blocked = inTheWay(existing, target, session.accountId);
        if (blocked) return blocked;
        const running = requests.get(existing.key);
        if (running) return running;
      }
      const attempt: Attempt = existing ?? {
        target,
        key: `${deps.now()}.${deps.uuid()}`,
        accountId: session.accountId,
      };
      if (!existing) writeSlot(attempt);
      const request = send(attempt, session.session).finally(() => {
        requests.delete(attempt.key);
        sending.delete(attempt.key);
        changed();
      });
      requests.set(attempt.key, request);
      sending.set(attempt.key, attempt.target);
      changed();
      return request;
    },

    /** Hear of every change to what `getSnapshot` shows. Returns the way to stop. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** The targets a request is out for, and the target of the attempt kept for a retry. Stable until it changes. */
    getSnapshot(): PublicationSnapshot {
      return snapshot;
    },

    /** Forget every link, request and attempt: for tests, and a page that starts over. */
    reset(): void {
      links.clear();
      requests.clear();
      sending.clear();
      writeSlot(null);
    },

    /** Give up on an attempt that may have succeeded; a request already on its way still lands. */
    abandon(attempt: string): void {
      end(attempt);
    },
  };
}

export type SharePublication = ReturnType<typeof createSharePublication>;

/** The service every flow shares: one page, one set of links, one attempt in the way. */
export const sharePublication: SharePublication = createSharePublication();
