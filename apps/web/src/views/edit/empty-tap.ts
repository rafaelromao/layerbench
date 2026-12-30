import type { Binding } from '@layerbench/core';

/** A character placed on an empty tap keeps the key's hold; anything else replaces the key. */
export function fillEmptyTap(current: Binding | undefined, tap: Binding): Binding {
  const typesCharacter =
    tap.kind === 'kp' ||
    tap.kind === 'unicode' ||
    tap.kind === 'dead_key' ||
    (tap.kind === 'macro' &&
      tap.symbols !== undefined &&
      tap.steps === undefined &&
      tap.then === undefined);
  if (!typesCharacter) return tap;
  return current?.kind === 'hold_tap' && current.tap.kind === 'none' ? { ...current, tap } : tap;
}
