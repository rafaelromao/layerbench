import { isDocumentId } from '@layerbench/core';
import { sourceRef } from '../community/ref.js';
import { customId, customRef } from '../custom/ref.js';

/**
 * How a variant is named, by its id: `variant:<id>`. This is the only place that spells it. It is
 * the reference a link names one by, and also the id its layout has, stored or carried whole in a
 * link: no document can have an id with a colon in it, so a variant's link is never taken for a
 * custom layout's, here or in a version of the app that knows no variants (ADR 0004).
 */
const VARIANT = 'variant:';

export function variantRef(id: string): string {
  return `${VARIANT}${id}`;
}

/** The id a reference, or the id of a layout, names a variant by; null when it names none. */
export function variantId(ref: string): string | null {
  if (!ref.startsWith(VARIANT)) return null;
  const id = ref.slice(VARIANT.length);
  return isDocumentId(id) ? id : null;
}

/**
 * How a link names what the layout session has stored, by the id it goes by there (`storedId`): a
 * custom layout's id, or `variant:<id>`.
 */
export function storedRef(storedId: string): string {
  return variantId(storedId) === null ? customRef(storedId) : storedId;
}

/** `1 variant`, `2 variants`. */
export function variantCount(n: number): string {
  return `${n} variant${n === 1 ? '' : 's'}`;
}

/** The document that is, as `collection/id`: how a change of what is stored is told. */
export function storedKey(storedId: string): string {
  const variant = variantId(storedId);
  return variant === null ? `layouts/${storedId}` : `variants/${variant}`;
}

/** Whether `ref` names a layout by the id it is stored by here: a custom layout, or a variant. */
export function isStoredRef(ref: string): boolean {
  return customId(ref) !== null || variantId(ref) !== null;
}

/**
 * What a new variant of a layout open would be a variant of, as a link names it: a variant's own
 * base, or the layout itself where it is stored or listed somewhere. None for any other, such as one
 * a link brought and nobody saved here.
 */
export function baseRefOf(open: {
  base: string | null;
  storedId: string | null;
  source: Parameters<typeof sourceRef>[0] | null;
}): string | null {
  if (open.base !== null) return open.base;
  if (open.storedId !== null) return storedRef(open.storedId);
  return open.source && sourceRef(open.source);
}
