import { customId } from '../custom/ref.js';
import {
  type AnalyzeWrite,
  fallbackForWrite,
  LAYOUT_TOO_LARGE_MESSAGE,
  LOCAL_ONLY_TOO_LONG_MESSAGE,
  nextAnalyzeSearch,
  OPEN_TOO_LONG_MESSAGE,
  RESTORE_TOO_LONG_MESSAGE,
  tell,
} from '../layout-session/analyze-search.js';
import type { DraftUpdate, LinkPort } from '../layout-session/session.js';
import { DEFAULT_PARAMS, parseParams, type RawSearch, toSearch } from '../url/params.js';

type Snapshot = { ref: string; tooLarge: boolean };

/**
 * The link as a test holds it: the Analyze address as a search, which takes what the link writes at
 * once, every write the session made to it, and a way to change it the way Back or a followed link
 * does, without the session writing it. It keeps the rules of the router's link, on an address that
 * takes any search unless it is given a budget (`tooLong`); `link-port.test.tsx` holds both links to
 * the same contract.
 *
 * It keeps no checkpoint unless it is made to (`checkpoints`): it refuses one as the router's link
 * refuses one the address cannot take, but tells the user nothing, so a test of the session sees the
 * link change only when a draft lands in it.
 */
export class MemoryLink implements LinkPort {
  /** Every layout the session put in the link and how: a custom layout opened, by its reference. */
  readonly writes: { ref: string; how: 'edit' | 'open' }[] = [];
  /** The custom layout the last write the link took gave, to keep while a snapshot is local-only. */
  compactRef: string | null = null;
  /** What the link told the user, in order. */
  readonly messages: string[] = [];
  private readonly listeners = new Set<(ref: string) => void>();
  private search: RawSearch;
  private navigation = 0;
  private localFallback: string | null = null;
  private readonly tooLong: (search: RawSearch) => boolean;
  private readonly checkpoints: boolean;

  constructor(
    ref: string,
    layer = 0,
    {
      tooLong = () => false,
      checkpoints = false,
      query = {},
    }: {
      tooLong?: (search: RawSearch) => boolean;
      checkpoints?: boolean;
      /** The rest of the address, besides the layout and its layer. */
      query?: RawSearch;
    } = {},
  ) {
    this.search = { ...query, layout: ref };
    if (layer !== DEFAULT_PARAMS.layer) this.search.layer = String(layer);
    this.tooLong = tooLong;
    this.checkpoints = checkpoints;
  }

  /** The address the link names. */
  get address(): RawSearch {
    return this.search;
  }

  /** The layer the link names. */
  get layer(): number {
    return parseParams(this.search).layer;
  }

  current(): string {
    return parseParams(this.search).layoutRef;
  }

  revision(): number {
    return this.navigation;
  }

  write(
    ref: string,
    how: 'edit' | 'open',
    savedRef?: string,
    tooLarge = false,
    draft?: DraftUpdate,
    localDraft?: () => string,
  ): void {
    this.take({ ref, how, savedRef, tooLarge, draft, localDraft }, this.tooLong);
  }

  checkpoint(ref: string, draft?: DraftUpdate): void {
    const write: AnalyzeWrite = { ref, how: 'edit', tooLarge: false, draft };
    if (this.checkpoints) this.take(write, this.tooLong);
    // Refused as on an address that takes nothing, without a message the app never shows for one.
    else this.take(write, () => true, true);
  }

  canOpen(ref: string): boolean {
    if (!this.tooLong(this.opened(ref))) return true;
    this.say(OPEN_TOO_LONG_MESSAGE);
    return false;
  }

  openSaved(ref: string, snapshot: Snapshot): boolean {
    const inline = this.opened(snapshot.ref);
    const useLocal = snapshot.tooLarge || this.tooLong(inline);
    const destination = useLocal ? this.opened(ref) : inline;
    if (useLocal && this.tooLong(destination)) {
      this.say(OPEN_TOO_LONG_MESSAGE);
      return false;
    }
    this.localFallback = ref;
    if (useLocal)
      this.say(snapshot.tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : LOCAL_ONLY_TOO_LONG_MESSAGE);
    this.search = destination;
    this.writes.push({ ref, how: 'open' });
    return true;
  }

  restore(snapshot: Snapshot, layer: number, localRef?: string): boolean {
    const destination = (ref: string) =>
      toSearch(parseParams(this.search), { layoutRef: ref, layer });
    const inline = destination(snapshot.ref);
    const needsFallback = snapshot.tooLarge || this.tooLong(inline);
    const next = needsFallback && localRef ? destination(localRef) : inline;
    if ((needsFallback && !localRef) || this.tooLong(next)) {
      this.say(RESTORE_TOO_LONG_MESSAGE);
      return false;
    }
    if (needsFallback && localRef) this.localFallback = localRef;
    this.search = next;
    this.writes.push({ ref: parseParams(next).layoutRef, how: 'edit' });
    return true;
  }

  canRename(from: string, to: string, snapshot: Snapshot): boolean {
    return !this.names(from) || this.renamed(to, snapshot) !== null;
  }

  async commitRename(from: string, to: string, snapshot: Snapshot): Promise<boolean> {
    if (!this.names(from)) return true;
    const next = this.renamed(to, snapshot);
    if (!next) return false;
    this.search = next;
    this.localFallback = to;
    this.writes.push({ ref: parseParams(next).layoutRef, how: 'edit' });
    return true;
  }

  subscribe(listener: (ref: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Back, or a link followed: the reference changes without the session writing it. */
  visit(ref: string): void {
    this.navigation += 1;
    if (ref === this.current()) return;
    this.search = { ...this.search, layout: ref };
    this.localFallback = null;
    for (const listener of this.listeners) listener(ref);
  }

  /** Write as the router's link does, on an address with the budget `tooLong`. */
  private take(write: AnalyzeWrite, tooLong: (search: RawSearch) => boolean, quiet = false): void {
    this.localFallback = fallbackForWrite(this.localFallback, write);
    const next = nextAnalyzeSearch(
      this.search,
      { ...write, fallback: this.localFallback },
      tooLong,
    );
    this.localFallback = next.fallback;
    if (next.search !== this.search) {
      this.search = next.search;
      this.writes.push({ ref: write.ref, how: write.how });
      if (write.savedRef !== undefined) this.compactRef = write.savedRef;
    }
    tell(next, write.draft, (message) => {
      if (!quiet) this.say(message);
    });
  }

  private say(message: string): void {
    this.messages.push(message);
  }

  /** The address with `ref` picked, on its first layer. */
  private opened(ref: string): RawSearch {
    return toSearch(parseParams(this.search), { layoutRef: ref, layer: DEFAULT_PARAMS.layer });
  }

  /** Whether the link names the custom layout `from`, by its reference or its id. */
  private names(from: string): boolean {
    const ref = this.current();
    return ref === from || ref === customId(from);
  }

  /** The address with a renamed layout's snapshot, or its new reference, in place of the old. */
  private renamed(to: string, snapshot: Snapshot): RawSearch | null {
    const inline = { ...this.search, layout: snapshot.ref };
    if (!snapshot.tooLarge && !this.tooLong(inline)) return inline;
    const compact: RawSearch = { ...this.search, layout: to };
    return this.tooLong(compact) ? null : compact;
  }
}
