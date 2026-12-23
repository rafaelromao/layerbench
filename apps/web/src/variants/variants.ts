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
