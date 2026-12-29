import {
  bundledLayout,
  isDocumentId,
  type Layout,
  type StorageAdapter,
  toCanonicalJson,
} from '@layerbench/core';
import { communityLayout } from '../community/community.js';
import { customError, readCustom } from '../custom/read.js';
import { decodeInline, encodeInlineSnapshot } from '../url/inline.js';
import { inlineRef, parseLayoutRef } from '../url/params.js';
import { variantId, variantRef } from '../variants/ref.js';
import { variantVersion } from '../variants/variants.js';
import { isLocalDraft, readLocalDraft } from './local-draft.js';

/** A layout of the Library's or of the community's, by its id: what a change can be proposed to. */
export interface LayoutSource {
  kind: 'bundled' | 'community';
  id: string;
}

/**
 * A layout a reference opened, the custom layout or the variant it is, if any, and the bundled or
 * community layout it is, if it is one; or why it would not open.
 */
export type Opened =
  | {
      ok: true;
      layout: Layout;
      /** The id it is stored by, which its link carries: a custom layout's, or `variant:<id>`. */
      storedId: string | null;
      source: LayoutSource | null;
      /** For a variant, the layout it is a variant of, as a link names it. */
      base?: string;
      /**
       * The version that was read of the layout stored, which an edit of it is made on; for a
       * variant, `variantVersion`.
       */
      sha?: string;
      /**
       * The layout carried is the one stored by `storedId` with changes not saved there: edits made
       * in another tab or browser, or the saved one changed since the link was made.
       */
      unsaved?: true;
      /** For a draft kept in this tab, the link of what it is an edit of (`Drafts.fromOf`). */
      from?: string;
    }
  | { ok: false; error: string };

/** Whether two layouts would be stored alike. */
export const same = (a: Layout, b: Layout) =>
  JSON.stringify(toCanonicalJson(a)) === JSON.stringify(toCanonicalJson(b));

/** A layout stored here, read by the id it is stored by: a custom layout, or a variant. */
interface Stored {
  storedId: string;
  layout: Layout;
  base?: string;
  sha?: string;
}

async function readStored(
  storedId: string,
  storage: StorageAdapter,
): Promise<{ ok: true; stored: Stored } | { ok: false; error: string }> {
  const variant = variantId(storedId);
  if (variant !== null) {
    const read = await readCustom(storage, 'variants', variant);
    if (read.status !== 'read') return { ok: false, error: customError('variants', variant, read) };
    const sha = read.sha && (await variantVersion(read.sha, read.doc.layout));
    return { ok: true, stored: { storedId, ...read.doc, ...(sha && { sha }) } };
  }
  const read = await readCustom(storage, 'layouts', storedId);
  if (read.status !== 'read') return { ok: false, error: customError('layouts', storedId, read) };
  return { ok: true, stored: { storedId, layout: read.doc, ...(read.sha && { sha: read.sha }) } };
}

/**
 * The custom layout, or the variant, a layout carried whole is: what `openLayout` says of it, and
 * `recognize` after.
 */
export interface Carried {
  storedId: string;
  /** For a variant, the layout it is a variant of. */
  base?: string;
  /** The version read, which a save goes over: a change saved after it is still a conflict. */
  sha?: string;
  /** What is carried differs from what is stored: that layout with changes not saved in it. */
  unsaved?: true;
}

/**
 * The custom layout saved under the id a layout carries whole, or the variant a `variant:<id>`
 * names, if one is there and can be read: the layout is that one, however it differs. Null where
 * the layout has no id, or one that names nothing saved here, or storage cannot be read: a layout
 * of its own.
 */
export async function readCarried(
  layout: Layout,
  storage: StorageAdapter,
): Promise<Carried | null> {
  const id = layout.id;
  if (!id || !(isDocumentId(id) || variantId(id) !== null)) return null;
  const read = await readStored(id, storage);
  if (!read.ok) return null;
  const { layout: stored, ...of } = read.stored;
  return { ...of, ...(!same(stored, layout) && { unsaved: true as const }) };
}

/**
 * Open a reference: a bundled layout's id, `custom:<id>`, `variant:<id>`, `community:<id>`, an id
 * alone, which names a custom layout when no bundled one has it (how short links work), or `inline:`
 * and the layout itself. Each says which custom layout, or variant, it is: a stored one is itself,
 * and a layout carried whole is the one saved here under the id it carries — its owner's link, opened
 * in another tab, browser or device. Where the contents differ, edits not saved or the saved one
 * changed since, it is that layout with changes not saved, and saving it saves over that layout (the
 * owner's decision, 2026-11-13). A layout carried whole whose id names nothing saved here, or that has
 * none, is a layout of its own, as is one when storage cannot be read; the session looks again
 * (`recognize`) before Save asks for a copy's name, and when the storage under it changes, as storage
 * may have it by then. Drafts are the layout session's to know: this does not.
 */
export async function openLayout(ref: string, storage: StorageAdapter): Promise<Opened> {
  if (isLocalDraft(ref)) {
    return (
      readLocalDraft(ref) ?? {
        ok: false,
        error: 'This local draft is no longer available in this tab.',
      }
    );
  }
  const parsed = parseLayoutRef(ref);

  if (parsed.kind === 'inline') {
    const decoded = await decodeInline(parsed.value);
    if (!decoded.ok) return { ok: false, error: decoded.error };
    const { layout } = decoded;
    const carried = await readCarried(layout, storage);
    return carried
      ? { ok: true, layout, source: null, ...carried }
      : { ok: true, layout, storedId: null, source: null };
  }

  if (parsed.kind === 'community') {
    // Not one's own, as a bundled layout is not: saving it makes a copy.
    const layout = await communityLayout(parsed.value);
    return layout
      ? { ok: true, layout, storedId: null, source: { kind: 'community', id: parsed.value } }
      : { ok: false, error: `community layout ${parsed.value} not found` };
  }

  if (parsed.kind === 'bundled') {
    const bundled = bundledLayout(parsed.value);
    if (bundled) {
      return {
        ok: true,
        layout: bundled,
        storedId: null,
        source: { kind: 'bundled', id: parsed.value },
      };
    }
    if (!isDocumentId(parsed.value))
      return { ok: false, error: `layout ${parsed.value} not found` };
  }

  const read = await readStored(
    parsed.kind === 'variant' ? variantRef(parsed.value) : parsed.value,
    storage,
  );
  return read.ok ? { ok: true, source: null, ...read.stored } : read;
}

/** The link of a custom layout: the layout itself, its id inside, so it opens for anyone sent it. */
export async function snapshotRef(layout: Layout, id: string): Promise<string> {
  return (await layoutSnapshot({ ...layout, id })).ref;
}

export async function layoutSnapshot(layout: Layout): Promise<{ ref: string; tooLarge: boolean }> {
  const { blob, tooLarge } = await encodeInlineSnapshot(layout);
  return { ref: inlineRef(blob), tooLarge };
}

/**
 * What a link should carry for a layout `ref` opened: a custom layout or a variant named by its id
 * travels whole, its id inside, as an id opens only where the layout is saved; anything else as it
 * is.
 */
export async function carriedLayout(
  ref: string,
  opened: { layout: Layout; storedId: string | null },
): Promise<{ ref: string; tooLarge: boolean }> {
  return opened.storedId !== null && parseLayoutRef(ref).kind !== 'inline'
    ? layoutSnapshot({ ...opened.layout, id: opened.storedId })
    : { ref, tooLarge: false };
}
