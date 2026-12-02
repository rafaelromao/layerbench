import type { DraftUpdate, LinkPort } from '../layout-session/session.js';

/**
 * The link as a test holds it: the layout reference, every write the session made to it, and a way
 * to change it the way Back or a followed link does, without the session writing it.
 */
export class MemoryLink implements LinkPort {
  readonly writes: { ref: string; how: 'edit' | 'open' }[] = [];
  compactRef: string | null = null;
  private readonly listeners = new Set<(ref: string) => void>();

  constructor(
    private ref: string,
    public layer = 0,
  ) {}

  current(): string {
    return this.ref;
  }

  write(
    ref: string,
    how: 'edit' | 'open',
    localRef?: string,
    tooLarge = false,
    draft?: DraftUpdate,
  ): void {
    if (tooLarge) return;
    this.writes.push({ ref, how });
    if (localRef !== undefined) this.compactRef = localRef;
    if (how === 'open') this.layer = 0;
    if (how === 'edit' && ref.startsWith('inline:') && draft) {
      const paired = draft.selection;
      if (paired?.current()) {
        this.layer = paired.layer;
        queueMicrotask(() => paired.settled(paired.layer));
      } else {
        this.layer = draft.resolveLayer?.(this.layer) ?? this.layer;
      }
    }
    this.change(ref);
    if (draft) queueMicrotask(() => draft.published());
  }

  /** Back, or a link followed: the reference changes and the session did not write it. */
  visit(ref: string): void {
    this.change(ref);
  }

  subscribe(listener: (ref: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private change(ref: string) {
    this.ref = ref;
    for (const listener of this.listeners) listener(ref);
  }
}
