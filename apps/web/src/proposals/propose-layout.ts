import {
  BUNDLED_LAYOUTS,
  documentMissing,
  type Layout,
  type StorageAdapter,
  toCanonicalJson,
} from '@layerbench/core';
import type { SubmitOutcome } from '../auth/github-session.js';
import type { SaveOptions } from '../custom/save-new.js';
import type { TakenLayout } from '../layout-session/save-layout.js';
import type { SaveResult } from '../layout-session/session.js';
import { forgetProposal, type Proposal, proposalOf, recordProposal } from './proposals.js';

/**
 * Propose change, from Analyze: a bundled or community layout one has edited is saved here as a
 * copy, and the change is proposed to the Library by a pull request, which the copy keeps until it
 * is merged or closed. Two steps, with the editor marked saved between them, before the proposal is
 * kept and sent: `proposeCopy`, then `sendProposal`.
 */

/** The name the copy of a proposal goes by, when not the layout's, and the layout it replaces. */
export interface CopyName {
  name: string;
  overwrite?: string;
}

/**
 * How proposing went: as a submission does; or a custom layout has the copy's name already; or the
 * copy could not be saved, so nothing was.
 */
export type ProposeOutcome =
  | SubmitOutcome
  | { kind: 'name-taken'; taken: TakenLayout }
  | { kind: 'unsaved'; error: string };

/**
 * Check that the layout can be proposed to `source`, the bundled or community layout it is a change
 * to, and save its copy: under the layout's name, or `copy`'s where a custom layout has that one. Saved, the
 * copy's id, the layout saved, which is the layout in hand itself under its own name, and the
 * layout the change is to; else how it went, nothing proposed.
 */
export async function proposeCopy(
  ports: { save: (layout: Layout, opts?: SaveOptions) => Promise<SaveResult> },
  {
    source,
    layout,
    copy,
  }: { source: Proposal['target'] | undefined; layout: Layout; copy?: CopyName },
): Promise<
  ProposeOutcome | { kind: 'saved'; id: string; named: Layout; source: Proposal['target'] }
> {
  if (!source) return { kind: 'failed', error: 'this layout is not one of the Library' };
  // The Library never lists two layouts under one name, so CI would refuse it.
  if (
    source.kind === 'bundled' &&
    BUNDLED_LAYOUTS.some((l) => l.id !== source.id && l.name === layout.name)
  ) {
    return {
      kind: 'refused',
      reason: `another layout that comes with the app is called ${layout.name}`,
    };
  }
  // What the Library has is signed: the sign-in server refuses a layout that names no author.
  if (documentMissing(layout).includes('author')) {
    return { kind: 'refused', reason: 'it names no author; give it one in Settings first' };
  }
  // The copy goes by the layout's name, or by another where a custom layout has that one; the
  // pull request proposes the layout's.
  const named = copy && copy.name !== layout.name ? { ...layout, name: copy.name } : layout;
  const saved = await ports.save(named, copy?.overwrite ? { overwrite: copy.overwrite } : {});
  if (!saved.ok) {
    return saved.reason === 'name-taken'
      ? { kind: 'name-taken', taken: saved.taken }
      : { kind: 'unsaved', error: saved.error };
  }
  return { kind: 'saved', id: saved.id, named, source };
}

/**
 * Keep the proposal beside the copy saved under `id`, and send the change to `source`. Kept before
 * it is sent, so a send that fails is tried again by the copy's next save. The pull request already
 * open for this layout stays its own until the server answers, as a layout proposed again from
 * Submit holds one.
 */
export async function sendProposal(
  ports: {
    storage: StorageAdapter;
    proposeChange: (target: Proposal['target'], doc: object) => Promise<SubmitOutcome>;
    /** The custom layouts changed: what lists them reads them again. */
    layoutsChanged: () => void;
    /** The proposals kept changed: what reads them (the tag beside the name) reads them again. */
    proposalsChanged: () => void;
  },
  { id, source, layout }: { id: string; source: Proposal['target']; layout: Layout },
): Promise<ProposeOutcome> {
  const { storage } = ports;
  const open = await proposalOf(storage, id).catch(() => null);
  const sameTarget = open?.target.kind === source.kind && open.target.id === source.id;
  const proposed = { name: layout.name, target: source, url: sameTarget ? open.url : null };
  await recordProposal(storage, id, proposed);
  const sent = await ports.proposeChange(source, toCanonicalJson({ ...layout, id: source.id }));
  if (sent.kind === 'refused') {
    // What the sign-in server refuses it would refuse again, with no pull request open: the copy
    // is a layout of one's own. One that is open stays followed.
    if (proposed.url === null) await forgetProposal(storage, id).catch(() => false);
    ports.proposalsChanged();
    return { kind: 'refused', reason: `${sent.reason}. Your copy is saved among your layouts` };
  }
  if (sent.kind === 'sent') {
    await recordProposal(storage, id, { ...proposed, url: sent.url });
    ports.layoutsChanged();
  }
  ports.proposalsChanged();
  return sent;
}
