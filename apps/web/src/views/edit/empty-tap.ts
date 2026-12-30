import type { Binding } from '@layerbench/core';

/** A character placed on an empty tap keeps the key's hold. */
export function fillEmptyTap(current: Binding | undefined, tap: Binding): Binding {
  return current?.kind === 'hold_tap' && current.tap.kind === 'none' ? { ...current, tap } : tap;
}
