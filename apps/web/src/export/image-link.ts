import { sharingSession } from '../auth/github-session.js';
import { MESSAGES as snapshotMessages } from '../sharing/publication.js';
import { MAX_STORED_TARGET_CHARS } from '../url/share-contract.js';
import { verifyShareTarget } from '../url/share-link.js';
import { publishSnapshot } from '../url/snapshot-api.js';

export type ImageLinkResult = { ok: true; url: string } | { ok: false; error: string };

/** Links already made, by the exact share target they open: reused, never made twice. */
const created = new Map<string, string>();
/** The idempotency key of a request that has not answered, so a retry is the same request. */
const keys = new Map<string, string>();

/** The link already made for this exact target, if any. A different target never matches. */
export function createdImageLink(target: string): string | null {
  return created.get(target) ?? null;
}

/** For tests: forget every link and pending key. */
export function resetImageLinks(): void {
  created.clear();
  keys.clear();
}

/**
 * Make the stored link of `target` (the share the image was frozen with, as the site's relative
 * address), after the user chose to. It is the Share flow's own steps: the same checks on the target,
 * the same session, the same service and the same messages. A link made before for this target is
 * returned as it is.
 */
export async function createImageLink(target: string): Promise<ImageLinkResult> {
  const known = created.get(target);
  if (known) return { ok: true, url: known };
  try {
    if (target.length > MAX_STORED_TARGET_CHARS)
      return { ok: false, error: 'These layouts are too large for a short link.' };
    const checked = await verifyShareTarget(target);
    if (!checked.ok) return { ok: false, error: checked.error };
    const session = await sharingSession();
    if (session.kind === 'sign-in') return { ok: false, error: snapshotMessages['sign-in'] };
    if (session.kind === 'unavailable') return { ok: false, error: snapshotMessages.unavailable };
    const key = keys.get(target) ?? `${Date.now()}.${crypto.randomUUID()}`;
    keys.set(target, key);
    const result = await publishSnapshot(
      import.meta.env.VITE_AUTH_ORIGIN ?? '',
      session.session,
      target,
      key,
    );
    if (result.kind !== 'created') {
      // An answer that says it was not made ends the request; an unavailable one may have been made.
      if (result.kind !== 'unavailable') keys.delete(target);
      return { ok: false, error: snapshotMessages[result.kind] };
    }
    const url = new URL(import.meta.env.BASE_URL, location.origin);
    url.searchParams.set('share', result.id);
    created.set(target, url.href);
    keys.delete(target);
    return { ok: true, url: url.href };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not create a link.' };
  }
}
