import { type Layout, type StorageAdapter, toCanonicalJson } from '@layerbench/core';
import type { SubmitOutcome } from '../auth/github-session.js';
import type { SaveOptions } from '../custom/save-new.js';
import {
  type Followed,
  followProposal,
  forgetProposal,
  type Proposal,
  type PullState,
} from '../proposals/proposals.js';
import { syncOf } from '../storage/syncing.js';
import { variantId } from '../variants/ref.js';
import { deleteVariant } from '../variants/variants.js';
import type { DuplicateResult, SaveResult } from './session.js';

/**
 * Analyze's Save, Save as copy and Promote, apart from what the page shows of them: each returns
 * what came of it, and Analyze tells it, marks the editor saved and asks again for a name. Save is
 * two steps, with the editor marked saved and the save told between them, before any proposal is
 * followed over the network: `saveLayout`, then `followSave`.
 */

/** The custom layout that already goes by a name. */
export interface TakenLayout {
  id: string;
  name: string;
}

/** What saving the layout in hand did. */
export type SaveOutcome =
  /**
   * Another custom layout has the name: ask again, to overwrite that one (unless this was already
   * an overwrite, refused as a name kept twice) or to rename this.
   */
  | { kind: 'name-taken'; layout: Layout; taken: TakenLayout; overwrite: boolean }
  /** Someone else changed the layout stored. */
  | { kind: 'conflict' }
  | { kind: 'failed'; error: string }
  /**
   * Saved under `id`. `layout` is the layout in hand itself (`from`) when it kept its name, or a
   * layout of its own under the name asked for: the editor compares them by identity.
   */
  | { kind: 'saved'; id: string; from: Layout; layout: Layout; leftBehind: boolean };

/**
 * Save `from`, under `name` when one was asked for: a copy's, or another than one taken.
 */
export async function saveLayout(
  ports: { save: (layout: Layout, opts?: SaveOptions) => Promise<SaveResult> },
  { layout: from, name, opts = {} }: { layout: Layout; name?: string; opts?: SaveOptions },
): Promise<SaveOutcome> {
  // The same name again is the layout as it is, so once saved it is clean.
  const layout = name === undefined || name === from.name ? from : { ...from, name };
  const saved = await ports.save(layout, opts);
  if (!saved.ok) {
    if (saved.reason === 'name-taken') {
      // An overwrite refused is of a name kept twice, in the gists and in this browser: only
      // another name gets past it.
      return {
        kind: 'name-taken',
        layout,
        taken: saved.taken,
        overwrite: opts.overwrite === undefined,
      };
    }
    return saved.reason === 'conflict'
      ? { kind: 'conflict' }
      : { kind: 'failed', error: saved.error };
  }
  return { kind: 'saved', id: saved.id, from, layout, leftBehind: saved.leftBehind };
}

/** What following a save needs: where proposals are kept, and the sign-in server's propose. */
export interface FollowPorts {
  storage: StorageAdapter;
  proposeChange: (target: Proposal['target'], doc: object) => Promise<SubmitOutcome>;
  /** The proposals kept changed: what reads them (the tag beside the name) reads them again. */
  proposalsChanged: () => void;
  /** What a pull request is now on GitHub; GitHub itself when not given. */
  pullState?: (url: string, kind: Proposal['target']['kind']) => Promise<PullState>;
}

/**
 * After the layout is saved under `id`, having been stored as `storedAs` (null for one not stored
 * before): a proposal kept under `id` for another layout goes, and the change proposed from this
 * layout, if any, follows it. What the follow did, or null when there was nothing to follow or it
 * failed.
 */
export async function followSave(
  ports: FollowPorts,
  { id, storedAs, layout }: { id: string; storedAs: string | null; layout: Layout },
): Promise<Followed | null> {
  // No change is proposed from a variant.
  if (variantId(id) !== null) return null;
  const { storage } = ports;
  // Saved under another id than it was stored by, as a new custom layout or over another one: a
  // proposal kept under that id is not this layout's, and goes.
  if (id !== storedAs && (await forgetProposal(storage, id).catch(() => false)))
    ports.proposalsChanged();
  // A change proposed from this layout follows it: its pull request, while open, gets this
  // version, under the name proposed.
  const followed =
    storedAs === null
      ? null
      : await followProposal(
          storage,
          storedAs,
          id,
          (proposal) =>
            ports.proposeChange(
              proposal.target,
              toCanonicalJson({ ...layout, id: proposal.target.id, name: proposal.name }),
            ),
          ports.pullState,
        ).catch(() => null);
  // The proposal moved with a rename, or was sent again, settled or refused: the tag reads it.
  if (followed && followed.kind !== 'none') ports.proposalsChanged();
  return followed;
}

/** What Save as copy did. */
export type DuplicateOutcome =
  | { kind: 'saved' }
  /** Storage has a layout by the name that the list the page read did not: ask again. */
  | { kind: 'name-taken'; taken: TakenLayout }
  | { kind: 'failed'; error: string };

/**
 * Save the layout in hand as a new custom layout under `name`, which the session opens in its place;
 * the layout it was made from is left alone.
 */
export async function duplicateLayout(
  ports: { duplicate: (layout: Layout) => Promise<DuplicateResult> },
  { layout, name }: { layout: Layout; name: string },
): Promise<DuplicateOutcome> {
  const result = await ports.duplicate({ ...layout, name });
  return result.ok ? { kind: 'saved' } : refusalOf(result);
}

/** Why the session made no custom layout, as Analyze tells it. */
function refusalOf(
  result: Extract<DuplicateResult, { ok: false }>,
): Exclude<DuplicateOutcome, { kind: 'saved' }> {
  return result.reason === 'name-taken'
    ? { kind: 'name-taken', taken: result.taken }
    : { kind: 'failed', error: result.error };
}

/** What Promote did: as Save as copy, and what became of the variant. */
export type PromoteOutcome =
  | Exclude<DuplicateOutcome, { kind: 'saved' }>
  /** `left`: it was to go, and could not, or not yet; it is as it was. */
  | { kind: 'saved'; variant: 'kept' | 'removed' | 'left' };

/**
 * Make a custom layout, under `name`, of the variant open, which the session then opens in its
 * place, and, where asked, remove the variant (`storedId`), but only once the custom layout is
 * stored: signed in, not while the account lacks it, as a renamed layout's old copy stays until then.
 * Nor is a variant that another tab saved since, whose edits the custom layout has not.
 */
export async function promoteVariant(
  ports: { duplicate: (layout: Layout) => Promise<DuplicateResult>; storage: StorageAdapter },
  {
    layout,
    name,
    storedId,
    version,
    remove,
  }: {
    layout: Layout;
    name: string;
    storedId: string;
    /** The version of the variant the editor has, which the custom layout is made of. */
    version: string | null;
    remove: boolean;
  },
): Promise<PromoteOutcome> {
  const { storage } = ports;
  const result = await ports.duplicate({ ...layout, name });
  if (!result.ok) return refusalOf(result);
  const variant = variantId(storedId);
  if (!remove || variant === null) return { kind: 'saved', variant: 'kept' };
  if (syncOf(storage)?.unsentToAccount('layouts', result.id))
    return { kind: 'saved', variant: 'left' };
  try {
    await deleteVariant(storage, variant, { name: layout.name, version });
    return { kind: 'saved', variant: 'removed' };
  } catch {
    return { kind: 'saved', variant: 'left' };
  }
}
