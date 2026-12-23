import {
  type IndexEntry,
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
import { syncOf } from '../storage/syncing.js';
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

/** The two versions one holds, as `variantVersion` writes it. */
const documentRead = (version: string | null) => version?.split('.')[0];
const layoutRead = (version: string | null) => version?.split('.')[1];

const layoutVersion = (layout: Layout) => sha1Hex(JSON.stringify(toCanonicalJson(layout)));

/** The variant `id` as storage has it now, or null where it has none that can be read. */
async function storedVariant(
  storage: StorageAdapter,
  id: string,
): Promise<(Variant & { sha: string }) | null> {
  const there = await storage.get('variants', id).catch(() => null);
  const parsed = there && parseVariant(there.doc);
  return there && parsed?.ok ? { ...parsed.variant, sha: there.meta.sha } : null;
}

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
  const now = await storedVariant(storage, id);
  const of = now?.base ?? base;
  if (of === null) throw new Error('the layout it is a variant of is not known');
  const onlyMoved = now !== null && layoutRead(version) === (await layoutVersion(now.layout));
  const basedOn = onlyMoved ? now.sha : documentRead(version);
  const doc = variantDoc(id, { base: of, layout });
  const { sha } = await storage.put('variants', id, doc, {
    message: `Save variant ${layout.name}`,
    ...(basedOn !== undefined && { basedOn }),
  });
  return { base: of, version: await variantVersion(sha, { ...layout, id: variantRef(id) }) };
}

/**
 * Store `layout` as a new variant of `base`, or, made beside another variant (`beside`, by its id),
 * of what that one is of by now. Its id is made up, and stays through every change of its name or its
 * base: two browsers never give two variants the same one.
 */
export async function createVariant(
  storage: StorageAdapter,
  layout: Layout,
  { base: known, beside }: { base: string; beside: string | null },
): Promise<string> {
  const base = (beside && (await storedVariant(storage, beside))?.base) || known;
  const id = crypto.randomUUID();
  await storage.put('variants', id, variantDoc(id, { base, layout }), {
    message: `New variant ${layout.name}`,
  });
  return id;
}

/** What the variant `id` is a variant of by now, as a link names it; null where it cannot be read. */
export async function storedBase(storage: StorageAdapter, id: string): Promise<string | null> {
  return (await storedVariant(storage, id))?.base ?? null;
}

/**
 * The variants of `base` there are now, and whether those are known to be all: not where the account
 * could not be listed, which may hold more of them.
 */
export async function listVariantsOf(
  storage: StorageAdapter,
  base: string,
): Promise<{ variants: IndexEntry[]; whole: boolean }> {
  const variants = (await storage.list('variants')).filter((v) => v.base === base);
  return { variants, whole: syncOf(storage)?.listedWhole('variants') ?? true };
}

/**
 * Delete the variants `ids`, each by itself, but for one that is of another layout than `base` by
 * now, where that is given: those that could not be, which are as they were.
 */
export async function deleteVariants(
  storage: StorageAdapter,
  ids: readonly string[],
  base?: string,
): Promise<string[]> {
  const left: string[] = [];
  for (const id of ids) {
    try {
      if (base !== undefined && (await storage.get('variants', id))?.doc.base !== base) continue;
      await storage.delete('variants', id, { message: 'Delete variant' });
    } catch {
      left.push(id);
    }
  }
  return left;
}

/**
 * Delete the variant `id`, read at `version`, whose layout is kept elsewhere now: not one another tab
 * saved since, whose edits are nowhere else. Whether it is gone.
 */
export async function deleteVariantRead(
  storage: StorageAdapter,
  id: string,
  version: string | null,
): Promise<boolean> {
  const now = await storedVariant(storage, id);
  if (now && layoutRead(version) !== (await layoutVersion(now.layout))) return false;
  return (await deleteVariants(storage, [id])).length === 0;
}

/**
 * Make every variant of `from` one of `to`, as when the layout they are of is renamed, or gives way
 * to the one it was proposed to: each is written as it is but for that. Whether every one was: false
 * where one could not be, or where they are not known to be all; the layout they were of is not to
 * be deleted then.
 */
export async function moveVariants(
  storage: StorageAdapter,
  from: string,
  to: string,
): Promise<boolean> {
  let own: Awaited<ReturnType<typeof listVariantsOf>>;
  try {
    own = await listVariantsOf(storage, from);
  } catch {
    return false;
  }
  let all = own.whole;
  for (const { id, name } of own.variants) {
    try {
      const there = await storage.get('variants', id);
      if (there?.doc.base !== from) continue;
      const doc = { ...there.doc, base: to };
      const message = `Move variant ${name}`;
      await storage.put('variants', id, doc, { message, basedOn: there.meta.sha });
    } catch {
      all = false;
    }
  }
  return all;
}

/**
 * What two versions of a variant come to, each changed apart since both were the version `was`, where
 * one of them only moved it to another layout (`moveVariants`): the edit the other made, on the
 * layout it is of now. Null where both edited it, which is for its owner to settle. Its documents
 * are compared as the stores version them, by their text, which a move leaves but for the base.
 */
export async function withMove(
  mine: JsonObject,
  theirs: JsonObject,
  was: string,
): Promise<JsonObject | null> {
  const isWhatItWas = async (doc: JsonObject) => (await sha1Hex(JSON.stringify(doc))) === was;
  if (await isWhatItWas({ ...theirs, base: mine.base })) return { ...mine, base: theirs.base };
  if (await isWhatItWas({ ...mine, base: theirs.base })) return { ...theirs, base: mine.base };
  return null;
}
