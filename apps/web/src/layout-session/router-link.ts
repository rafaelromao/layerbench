import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { customId } from '../custom/ref.js';
import { toast } from '../state/toasts.js';
import { addressTooLong } from '../url/address-budget.js';
import { DEFAULT_PARAMS, parseParams, type RawSearch, toSearch } from '../url/params.js';
import {
  type AnalyzeWrite,
  fallbackForWrite,
  LAYOUT_TOO_LARGE_MESSAGE,
  LOCAL_ONLY_TOO_LONG_MESSAGE,
  nextAnalyzeSearch,
  OPEN_TOO_LONG_MESSAGE,
  RESTORE_TOO_LONG_MESSAGE,
  tell,
} from './analyze-search.js';
import type { DraftUpdate, LinkPort } from './session.js';

type Navigate = ReturnType<typeof useNavigate>;

/**
 * The link port over the app's router, on Analyze. What the session writes replaces the reference
 * in place, the page left where it was scrolled to; whatever else changes it — Back, a link followed
 * — reaches the session through `follow`, which the view calls with the reference the link names.
 */
export class RouterLink implements LinkPort {
  private readonly listeners = new Set<(ref: string) => void>();
  private navigation = 0;
  /** The layout stored that this link falls back to when a draft does not fit in the address. */
  private localFallback: string | null = null;
  private observedHref: string | null = null;
  /** What this link's own writes put in the address, until the router reports each landing. */
  private ownWrites: { fingerprint: string }[] = [];
  private collecting: { fingerprint: string }[] | null = null;

  constructor(
    private ref: string,
    private search: RawSearch,
    private readonly navigate: (opts: Parameters<Navigate>[0]) => unknown,
    /** Whether the address cannot take a search: by default, the Analyze address's own budget. */
    private readonly budget: (search: RawSearch) => boolean = (search) =>
      addressTooLong('analyze', search, window.location.origin),
  ) {}

  current(): string {
    return this.ref;
  }

  restore(snapshot: { ref: string; tooLarge: boolean }, layer: number, localRef?: string): boolean {
    let accepted = false;
    this.go({
      to: '/analyze',
      search: ((previous: RawSearch) => {
        const destination = (ref: string) =>
          toSearch(parseParams(previous), { layoutRef: ref, layer });
        const inline = destination(snapshot.ref);
        const needsFallback = snapshot.tooLarge || this.tooLong(inline);
        const next = needsFallback && localRef ? destination(localRef) : inline;
        if ((needsFallback && !localRef) || this.tooLong(next)) {
          toast.error(RESTORE_TOO_LONG_MESSAGE);
          return previous;
        }
        accepted = true;
        this.ref = parseParams(next).layoutRef;
        if (needsFallback && localRef) this.localFallback = localRef;
        return this.written(next);
      }) as never,
      replace: true,
      resetScroll: false,
    });
    return accepted;
  }

  revision(): number {
    return this.navigation;
  }

  openSaved(localRef: string, snapshot: { ref: string; tooLarge: boolean }): boolean {
    const inline = this.openSearch(this.search, snapshot.ref);
    const useLocal = snapshot.tooLarge || this.tooLong(inline);
    const destination = useLocal ? this.openSearch(this.search, localRef) : inline;
    if (useLocal && this.tooLong(destination)) {
      this.reportRefusal();
      return false;
    }
    this.localFallback = localRef;
    this.ref = useLocal ? localRef : snapshot.ref;
    if (useLocal)
      toast.error(snapshot.tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : LOCAL_ONLY_TOO_LONG_MESSAGE);
    this.go({
      to: '/analyze',
      search: this.written(destination) as never,
      replace: true,
      resetScroll: false,
    });
    return true;
  }

  private tooLong(search: RawSearch): boolean {
    return this.budget(search);
  }

  private reportRefusal(): void {
    toast.error(OPEN_TOO_LONG_MESSAGE);
  }

  canOpen(ref: string): boolean {
    if (this.tooLong(this.openSearch(this.search, ref))) {
      this.reportRefusal();
      return false;
    }
    return true;
  }

  canRename(from: string, to: string, snapshot: { ref: string; tooLarge: boolean }): boolean {
    const ref = parseParams(this.search).layoutRef;
    if (ref !== from && ref !== customId(from)) return true;
    return this.renameSearch(this.search, to, snapshot) !== null;
  }

  private renameSearch(
    search: RawSearch,
    to: string,
    snapshot: { ref: string; tooLarge: boolean },
  ): RawSearch | null {
    const inline = { ...search, layout: snapshot.ref };
    if (!snapshot.tooLarge && !this.tooLong(inline)) return inline;
    const compact: RawSearch = { ...search, layout: to };
    return this.tooLong(compact) ? null : compact;
  }

  async commitRename(
    from: string,
    to: string,
    snapshot: { ref: string; tooLarge: boolean },
  ): Promise<boolean> {
    const revision = this.revision();
    const current = parseParams(this.search).layoutRef;
    if (current !== from && current !== customId(from)) return true;
    let accepted: string | null = null;
    await this.go({
      to: '/analyze',
      search: ((previous: RawSearch) => {
        if (revision !== this.revision() || parseParams(previous).layoutRef !== current)
          return previous;
        const next = this.renameSearch(previous, to, snapshot);
        if (!next) return previous;
        accepted = parseParams(next).layoutRef;
        this.ref = accepted;
        this.localFallback = to;
        return this.written(next);
      }) as never,
      replace: true,
      resetScroll: false,
    });
    return accepted !== null && parseParams(this.search).layoutRef === accepted;
  }

  private openSearch(search: RawSearch, ref: string): RawSearch {
    return toSearch(parseParams(search), {
      layoutRef: ref,
      layer: DEFAULT_PARAMS.layer,
    });
  }

  checkpoint(ref: string, draft?: DraftUpdate): void {
    this.write(ref, 'edit', undefined, false, draft);
  }

  write(
    ref: string,
    how: 'edit' | 'open',
    savedRef?: string,
    tooLarge = false,
    draft?: DraftUpdate,
    localDraft?: () => string,
  ): void {
    const request: AnalyzeWrite = { ref, how, savedRef, tooLarge, draft, localDraft };
    this.ref = ref;
    this.localFallback = fallbackForWrite(this.localFallback, request);
    this.go({
      to: '/analyze',
      // Written onto whatever the link holds by then, so settings changed meanwhile stay.
      search: ((prev: RawSearch) => {
        const next = nextAnalyzeSearch(
          prev,
          { ...request, fallback: this.localFallback },
          (search) => this.tooLong(search),
        );
        this.ref = next.ref;
        this.localFallback = next.fallback;
        tell(next, draft, (message) => toast.error(message));
        return next.search === prev ? prev : this.written(next.search);
      }) as never,
      replace: true,
      resetScroll: false,
    });
  }

  /** Note a search this link is about to put in the address, so its landing is known for its own. */
  private written(search: RawSearch): RawSearch {
    const entry = { fingerprint: fingerprint(search) };
    this.ownWrites = [...this.ownWrites, entry].slice(-8);
    this.collecting?.push(entry);
    return search;
  }

  /**
   * Navigate, and once the router has settled what was asked, forget the writes it made: one that
   * left the address as it was never lands, and must not stand for a later replacement.
   */
  private go(opts: Parameters<Navigate>[0]): Promise<unknown> {
    const made: { fingerprint: string }[] = [];
    this.collecting = made;
    let result: unknown;
    try {
      result = this.navigate(opts);
    } finally {
      this.collecting = null;
    }
    return Promise.resolve(result).finally(() => {
      this.ownWrites = this.ownWrites.filter((entry) => !made.includes(entry));
    });
  }

  /**
   * Whether an address the router reports is the landing of a write of this link, which is no
   * navigation: it takes that write off the list. Only a replacement can be one, and the caller
   * says so.
   */
  acknowledge(search: RawSearch): boolean {
    const at = this.ownWrites.findIndex((entry) => entry.fingerprint === fingerprint(search));
    if (at < 0) return false;
    this.ownWrites = this.ownWrites.slice(at + 1);
    return true;
  }

  /** The reference the link names now, as the router has it. */
  follow(ref: string, href: string, search: RawSearch, navigation = false, own = false): void {
    if (navigation || (!own && this.observedHref !== null && this.observedHref !== href))
      this.navigation += 1;
    this.observedHref = href;
    this.search = search;
    if (ref === this.ref) return;
    this.localFallback = null;
    this.ref = ref;
    for (const listener of this.listeners) listener(ref);
  }

  /** Navigation happened: what was written before it no longer stands for what lands next. */
  forget(): void {
    this.ownWrites = [];
  }

  subscribe(listener: (ref: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** A search as the router may hold it, numbers and all, compared as written. */
function fingerprint(search: RawSearch): string {
  return JSON.stringify(
    Object.entries(search)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/** The link of the view this is called in, as a port: one for as long as the view is mounted. */
export function useRouterLink(): RouterLink {
  const location = useLocation();
  const search = location.search as RawSearch;
  const ref = parseParams(search).layoutRef;
  const router = useRouter();
  const navigate = useNavigate();
  const navigateNow = useRef(navigate);
  navigateNow.current = navigate;
  const [link] = useState(() => new RouterLink(ref, search, (opts) => navigateNow.current(opts)));
  useEffect(
    () =>
      router.history.subscribe(({ action }) => {
        const next = router.state.location;
        const nextSearch = next.search as RawSearch;
        // A replacement that is a write of the link's own is its acknowledgement, not history.
        const own = action.type === 'REPLACE' && link.acknowledge(nextSearch);
        if (!own) link.forget();
        link.follow(parseParams(nextSearch).layoutRef, next.href, nextSearch, !own, own);
      }),
    [link, router],
  );
  useEffect(() => link.follow(ref, location.href, search), [link, ref, location.href, search]);
  return link;
}
