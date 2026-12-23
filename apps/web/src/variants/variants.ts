import {
  isDocumentId,
  type JsonObject,
  type Layout,
  type StorageAdapter,
  safeParseLayout,
  toCanonicalJson,
} from '@layerbench/core';
import { communityId } from '../community/ref.js';
import { customId } from '../custom/ref.js';
import { sha1Hex } from '../storage/indexeddb.js';
import { variantRef } from './ref.js';

/**
 * Variants: whole layouts their owner keeps beside another one, their base. Each is a document of
 * its own, which names its base; the base's says nothing of them, so nothing sent from it can.
 */
export interface Variant {
  /** The layout it is a variant of, as a link names it: a bundled id, `community:<id>` or `custom:<id>`. */
  base: string;
  /** The layout, whole, whose id is `variant:<id>`. */
  layout: Layout;
}

/** Whether `ref` names a layout there can be variants of: any that is stored somewhere by itself. */
function isBase(ref: unknown): ref is string {
  return (
    typeof ref === 'string' &&
    (isDocumentId(ref) || customId(ref) !== null || communityId(ref) !== null)
  );
}

/** A variant as storage holds it, or why it is none. */
export function parseVariant(
  doc: JsonObject,
): { ok: true; variant: Variant } | { ok: false; error: string } {
  if (!isBase(doc.base)) return { ok: false, error: 'not a variant of any layout' };
  const parsed = safeParseLayout(doc.layout);
  return parsed.ok ? { ok: true, variant: { base: doc.base, layout: parsed.layout } } : parsed;
}

function variantDoc(id: string, { base, layout }: Variant): JsonObject {
  return { base, layout: toCanonicalJson({ ...layout, id: variantRef(id) }) };
}

/**
 * The version of a variant an editor read, which a save of it is an edit of: its document's (`sha`),
 * and beside it its layout's alone. Its document is also written again when its base moves, as when
 * that is renamed, which is no edit of the variant: a save made on the version before one of those
 * is told by the layout's to be an edit of what is stored now (`saveVariant`).
 */
export async function variantVersion(sha: string, layout: Layout): Promise<string> {
  return `${sha}.${await layoutVersion(layout)}`;
}

const layoutVersion = (layout: Layout) => sha1Hex(JSON.stringify(toCanonicalJson(layout)));

/**
 * Save `layout` over the variant `id`, read at `version`, on the base it has by now. One deleted
 * since is made again, on the base it had: `base`. Returns that base, and the version written.
 */
export async function saveVariant(
  storage: StorageAdapter,
  id: string,
  layout: Layout,
  { base, version }: { base: string | null; version: string | null },
): Promise<{ base: string; version: string }> {
  const there = await storage.get('variants', id).catch(() => null);
  const parsed = there ? parseVariant(there.doc) : null;
  const now = there && parsed?.ok ? { ...parsed.variant, sha: there.meta.sha } : null;
  const of = now?.base ?? base;
  if (of === null) throw new Error('the layout it is a variant of is not known');
  const [readAt, readLayout] = version?.split('.') ?? [];
  const onlyMoved = now !== null && readLayout === (await layoutVersion(now.layout));
  const basedOn = onlyMoved ? now.sha : readAt;
  const doc = variantDoc(id, { base: of, layout });
  const { sha } = await storage.put('variants', id, doc, {
    message: `Save variant ${layout.name}`,
    ...(basedOn !== undefined && { basedOn }),
  });
  return { base: of, version: await variantVersion(sha, { ...layout, id: variantRef(id) }) };
}

/**
 * Store `layout` as a new variant of `base`. Its id is made up, and stays through every change of
 * its name or its base: two browsers never give two variants the same one.
 */
export async function createVariant(
  storage: StorageAdapter,
  base: string,
  layout: Layout,
): Promise<string> {
  const id = crypto.randomUUID();
  await storage.put('variants', id, variantDoc(id, { base, layout }), {
    message: `New variant ${layout.name}`,
  });
  return id;
}

/** Delete the variants `ids`, each by itself: those that could not be, which are as they were. */
export async function deleteVariants(
  storage: StorageAdapter,
  ids: readonly string[],
): Promise<string[]> {
  const left: string[] = [];
  for (const id of ids) {
    try {
      await storage.delete('variants', id, { message: 'Delete variant' });
    } catch {
      left.push(id);
    }
  }
  return left;
}
