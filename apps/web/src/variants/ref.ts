import { isDocumentId } from '@layerbench/core';
import { customRef } from '../custom/ref.js';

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
