/**
 * Whether an unsaved edit is in the editor, while the link still names the layout it started from.
 * The address bar must not show that layout's public path then, for the draft that replaces it is
 * written a moment after the last edit: the public path would name a layout that is not on screen.
 * The layout session reports each edit here, the moment it is made, and the address reads it.
 */
const holders = new Set<symbol>();
const listeners = new Set<() => void>();
let held = false;

function publish(): void {
  const next = holders.size > 0;
  if (next === held) return;
  held = next;
  for (const listener of listeners) listener();
}

/** Say whether `who` has an unsaved edit, which keeps the public path out of the address. */
export function holdAddress(who: symbol, unsaved: boolean): void {
  if (unsaved) holders.add(who);
  else holders.delete(who);
  publish();
}

export function addressHeld(): boolean {
  return held;
}

export function subscribeAddressHold(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
