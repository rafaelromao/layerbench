import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { customId } from '../custom/ref.js';
import { toast } from '../state/toasts.js';
import { DEFAULT_PARAMS, parseParams, type RawSearch, toSearch } from '../url/params.js';
import {
  isPortableLayoutRef,
  parsePortableSearch,
  portableSearchTooLong,
  retainPortableState,
} from '../url/share-target.js';
import type { DraftUpdate, LinkPort } from './session.js';

type Navigate = ReturnType<typeof useNavigate>;

const LOCAL_ONLY_TOO_LONG_MESSAGE =
  'This layout is open on this device only because the shared URL would be too long. Shorten the layout description or choose a smaller custom rule set, then share again.';
const LAYOUT_TOO_LARGE_MESSAGE =
  'The layout snapshot exceeds the 2 MB limit. Shorten the layout description, then share again.';
const DRAFT_TOO_LONG_MESSAGE =
  'The draft URL would be too long. Your edit is still in the editor; shorten the layout description or choose a smaller custom rule set.';

/**
 * The link port over the app's router, on Analyze. What the session writes replaces the reference
 * in place, the page left where it was scrolled to; whatever else changes it — Back, a link followed
 * — reaches the session through `follow`, which the view calls with the reference the link names.
 */
export class RouterLink implements LinkPort {
  private readonly listeners = new Set<(ref: string) => void>();
  private navigation = 0;
  private localPortableFallback: { localRef: string } | null = null;
  private observedHref: string | null = null;
  /** What this link's own writes put in the address, until the router reports each landing. */
  private ownWrites: { fingerprint: string }[] = [];
  private collecting: { fingerprint: string }[] | null = null;

  constructor(
    private ref: string,
    private search: RawSearch,
    private readonly navigate: (opts: Parameters<Navigate>[0]) => unknown,
  ) {}

  current(): string {
    return this.ref;
  }

  restore(snapshot: { ref: string; tooLarge: boolean }, layer: number, localRef?: string): boolean {
    let accepted = false;
    this.go({
      to: '/analyze',
      search: ((previous: RawSearch) => {
        const destination = (ref: string) => {
          const next = retainPortableState(
            previous,
            toSearch(parseParams(previous), { layoutRef: ref, layer }),
          );
          if (!isPortableLayoutRef(ref)) delete next.share;
          return next;
        };
        const inline = destination(snapshot.ref);
        const needsFallback = snapshot.tooLarge || this.tooLong(inline);
        const next = needsFallback && localRef ? destination(localRef) : inline;
        if ((needsFallback && !localRef) || this.tooLong(next)) {
          toast.error(
            'Restoring this layout would make the URL too long. Choose a smaller custom rule set first.',
          );
          return previous;
        }
        accepted = true;
        this.ref = parseParams(next).layoutRef;
        if (needsFallback && localRef) this.localPortableFallback = { localRef };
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
    this.localPortableFallback = { localRef };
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
    return portableSearchTooLong('analyze', search, window.location.origin);
  }

  private reportRefusal(): void {
    toast.error(
      'This layout would make the analysis URL too long. Choose a smaller custom rule set or layout; Analyze is unchanged.',
    );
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
    delete compact.share;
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
        this.localPortableFallback = { localRef: to };
        return this.written(next);
      }) as never,
      replace: true,
      resetScroll: false,
    });
    return accepted !== null && parseParams(this.search).layoutRef === accepted;
  }

  private openSearch(search: RawSearch, ref: string): RawSearch {
    const next = toSearch(parseParams(search), {
      layoutRef: ref,
      layer: DEFAULT_PARAMS.layer,
    });
    const retained = retainPortableState(search, next);
    if (String(search.share) !== '1' || !isPortableLayoutRef(ref)) delete retained.share;
    return retained;
  }

  write(
    ref: string,
    how: 'edit' | 'open',
    savedRef?: string,
    tooLarge = false,
    draft?: DraftUpdate,
  ): void {
    this.ref = ref;
    if (this.localPortableFallback && savedRef !== undefined) {
      this.localPortableFallback = { localRef: savedRef };
    }
    if (this.localPortableFallback && (how === 'open' || customId(ref) !== null)) {
      this.localPortableFallback = customId(ref) !== null ? { localRef: ref } : null;
    }
    this.go({
      to: '/analyze',
      // Written onto whatever the link holds by then, so settings changed meanwhile stay. A layout
      // picked starts on its first layer.
      search: ((prev: RawSearch) => {
        if (how === 'edit' && ref.startsWith('inline:')) {
          const selection = draft?.selection;
          const previousLayer = parseParams(prev).layer;
          const paired = selection?.current() ?? false;
          const draftLayer = paired ? undefined : draft?.resolveLayer?.(previousLayer);
          const previousLayout = typeof prev.layout === 'string' ? prev.layout : null;
          const localRef =
            this.localPortableFallback?.localRef ??
            (previousLayout !== null && customId(previousLayout) !== null ? previousLayout : null);
          let candidate: RawSearch = { ...prev, layout: ref };
          if (
            selection &&
            !paired &&
            draftLayer === undefined &&
            previousLayer >= selection.count
          ) {
            this.ref = parseParams(prev).layoutRef;
            return prev;
          }
          if (selection && paired) {
            const selected: RawSearch = { ...candidate, layer: String(selection.layer) };
            if (selection.layer === DEFAULT_PARAMS.layer) delete selected.layer;
            let acceptedLayer = previousLayer;
            if (!tooLarge && !this.tooLong(selected)) {
              candidate = selected;
              acceptedLayer = selection.layer;
            } else if (!tooLarge) {
              toast.error(
                'This layer change would make the URL too long. Choose a smaller rule set.',
              );
            }
            queueMicrotask(() => selection.settled(acceptedLayer));
            if (
              acceptedLayer !== selection.layer &&
              (tooLarge || previousLayer >= selection.count || this.tooLong(candidate))
            ) {
              this.ref = parseParams(prev).layoutRef;
              if (tooLarge) toast.error(LAYOUT_TOO_LARGE_MESSAGE);
              return prev;
            }
          }
          if (draftLayer !== undefined && draftLayer !== previousLayer) {
            const selected: RawSearch = { ...candidate, layer: String(draftLayer) };
            if (draftLayer === DEFAULT_PARAMS.layer) delete selected.layer;
            if (tooLarge || this.tooLong(selected)) {
              this.ref = parseParams(prev).layoutRef;
              toast.error(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : DRAFT_TOO_LONG_MESSAGE);
              return prev;
            }
            candidate = selected;
          }
          const portableCandidate = { ...candidate, share: '1' };
          const tooLong = this.tooLong(candidate);
          if (tooLong || tooLarge) {
            const fallback = savedRef ?? localRef;
            if (fallback !== null) {
              const kept = this.keepLocalOnly(prev, candidate, fallback, tooLarge);
              return kept === prev ? kept : this.written(kept);
            }
            this.ref = parseParams(prev).layoutRef;
            toast.error(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : DRAFT_TOO_LONG_MESSAGE);
            return prev;
          } else if (localRef !== null || prev.share === '1') {
            const portable = parsePortableSearch('analyze', portableCandidate);
            if (portable?.ok && !this.tooLong(portableCandidate)) {
              if (localRef !== null) this.localPortableFallback = { localRef };
              candidate = portableCandidate;
            }
          }
          if (draft) queueMicrotask(() => draft.published());
          return this.written(candidate);
        }
        if (how === 'edit') {
          const candidate = { ...prev, layout: ref };
          if (!this.tooLong(candidate)) return this.written(candidate);
          this.ref = parseParams(prev).layoutRef;
          toast.error(DRAFT_TOO_LONG_MESSAGE);
          return prev;
        }
        return this.written(this.openSearch(prev, ref));
      }) as never,
      replace: true,
      resetScroll: false,
    });
  }

  private keepLocalOnly(
    previous: RawSearch,
    search: RawSearch,
    localRef: string,
    tooLarge: boolean,
  ): RawSearch {
    const localOnly: RawSearch = { ...search, layout: localRef };
    // A draft's layer index belongs to its own layer order. Keep the previous selection only
    // when the URL already named this saved layout; otherwise reopen it on its base layer.
    if (previous.layout === localRef && previous.layer !== undefined) {
      localOnly.layer = previous.layer;
    } else {
      delete localOnly.layer;
    }
    delete localOnly.share;
    if (portableSearchTooLong('analyze', localOnly, window.location.origin)) {
      this.ref = parseParams(previous).layoutRef;
      toast.error(
        [
          'Even the saved layout reference would make the analysis URL too long.',
          'Choose a smaller custom rule set, then try again.',
        ].join(' '),
      );
      return previous;
    }
    this.localPortableFallback = { localRef };
    this.ref = localRef;
    toast.error(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : LOCAL_ONLY_TOO_LONG_MESSAGE);
    return localOnly;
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
    this.localPortableFallback = null;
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
