import { stableStringify } from '@layerbench/core';

/**
 * Whether two documents, or two parts of them, say the same, whichever order their keys came in: as
 * the sync tells a copy from a change, and the pages a set read again from another. A field that is
 * `undefined` counts as `null`, not as missing, so a document still in memory can differ from what
 * storage reads back of it. `sameDocument` (`custom/save-new.ts`) takes such a field as missing.
 */
export function sameStored(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}
