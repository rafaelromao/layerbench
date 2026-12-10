import type { Opened } from './open.js';

/** In-memory snapshots belong to this tab and are never share targets. */
const drafts = new Map<string, Extract<Opened, { ok: true }>>();

export function keepLocalDraft(draft: Omit<Extract<Opened, { ok: true }>, 'ok'>): string {
  const ref = `local-draft:${crypto.randomUUID()}`;
  drafts.set(ref, { ok: true, ...structuredClone(draft) });
  return ref;
}

export function readLocalDraft(ref: string): Extract<Opened, { ok: true }> | null {
  const draft = drafts.get(ref);
  return draft ? structuredClone(draft) : null;
}

/** Release a checkpoint superseded within the same history entry. */
export function forgetLocalDraft(ref: string): void {
  drafts.delete(ref);
}
