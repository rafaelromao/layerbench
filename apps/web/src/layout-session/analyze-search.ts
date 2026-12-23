import { isInlineRef } from '../contract/share-contract.js';
import { DEFAULT_PARAMS, parseParams, type RawSearch, toSearch } from '../url/params.js';
import { isStoredRef } from '../variants/ref.js';
import { isLocalDraft } from './local-draft.js';
import type { DraftUpdate } from './session.js';

export const LOCAL_ONLY_TOO_LONG_MESSAGE =
  'This layout is open on this device only because the shared URL would be too long. Shorten the layout description, then share again.';
export const LAYOUT_TOO_LARGE_MESSAGE =
  'The layout snapshot exceeds the 2 MB limit. Shorten the layout description, then share again.';
const DRAFT_TOO_LONG_MESSAGE =
  'The draft URL would be too long. Your edit is still in the editor; shorten the layout description.';
const LAYER_TOO_LONG_MESSAGE =
  'This layer change would make the URL too long. Choose a smaller layout.';
const SAVED_TOO_LONG_MESSAGE = [
  'Even the saved layout reference would make the analysis URL too long.',
  'Shorten the layout description, then try again.',
].join(' ');
/** A layout picked, or a custom one opened, that the address cannot take. */
export const OPEN_TOO_LONG_MESSAGE =
  'This layout would make the analysis URL too long. Choose a smaller layout; Analyze is unchanged.';
/** Undo back to the layout as saved, which the address cannot take. */
export const RESTORE_TOO_LONG_MESSAGE = 'Restoring this layout would make the URL too long.';

/** One write of the layout in the link, as the layout session asks for it. */
export interface AnalyzeWrite {
  ref: string;
  /** `edit` leaves the rest of the page as it is; `open` is a layout picked, on its first layer. */
  how: 'edit' | 'open';
  /** The layout stored that the snapshot is of, kept current while an oversized one is local-only. */
  savedRef?: string;
  /** Whether the snapshot exceeds the reader's inflated limit, however long its address. */
  tooLarge?: boolean;
  draft?: DraftUpdate;
  /** Keep the draft in this tab, for a draft the address cannot take: its reference. */
  localDraft?: () => string;
}

/** A write, with the layout stored that the link falls back to when the address is read. */
export interface AnalyzeRequest extends AnalyzeWrite {
  fallback: string | null;
}

/**
 * Something a write tells once the address is settled: the user a message, or a paired selection
 * the layer it landed on.
 */
export type Told = { message: string } | { settled: number };

/** What one write makes of the Analyze address. */
export interface NextAnalyzeSearch {
  /** The search to put in the address: `prev` itself when the write is refused. */
  search: RawSearch;
  /** The layout reference the link holds afterwards. */
  ref: string;
  /** What to tell, in this order. */
  told: Told[];
  /** Whether to tell the draft, after the rest, that the address took it. */
  published: boolean;
  /** The layout stored to fall back to from now on. */
  fallback: string | null;
}

/**
 * The layout stored, a custom layout or a variant, that a link falls back to once `write` is asked of
 * it, before the address is read. A link falls back to none until it has opened, restored or kept
 * local only one of those; then one given replaces it, one written replaces it too, and a layout
 * picked forgets it.
 */
export function fallbackForWrite(fallback: string | null, write: AnalyzeWrite): string | null {
  let next = fallback;
  if (next !== null && write.savedRef !== undefined) next = write.savedRef;
  if (next !== null && (write.how === 'open' || isStoredRef(write.ref))) {
    next = isStoredRef(write.ref) ? write.ref : null;
  }
  return next;
}

/**
 * What a write of the layout makes of the Analyze address `prev`, on an address that cannot take a
 * search `tooLong` says is. Settings changed meanwhile stay, as the write lands on whatever the
 * address holds by then; a layout picked starts on its first layer. A draft lands with the layer
 * its paired selection asks for, or with the address's layer as it resolves it in its own layer
 * order. One the address cannot take is kept in the tab when it can be, or else is kept local only
 * under its custom layout, or is refused, and the reference the link holds goes back to the one the
 * address names. It calls the draft's own callbacks, and the local-draft maker only for a draft the
 * address cannot take, in that order, and does nothing else: what it tells, the caller tells.
 */
export function nextAnalyzeSearch(
  prev: RawSearch,
  request: AnalyzeRequest,
  tooLong: (search: RawSearch) => boolean,
): NextAnalyzeSearch {
  const { ref, how, savedRef, draft, localDraft } = request;
  let tooLarge = request.tooLarge ?? false;
  let held = ref;
  let fallback = request.fallback;
  const told: Told[] = [];
  const result = (search: RawSearch, published = false): NextAnalyzeSearch => ({
    search,
    ref: held,
    told,
    published,
    fallback,
  });
  const refused = (message?: string): NextAnalyzeSearch => {
    held = parseParams(prev).layoutRef;
    if (message !== undefined) told.push({ message });
    return result(prev);
  };

  if (how === 'open') {
    return result(toSearch(parseParams(prev), { layoutRef: ref, layer: DEFAULT_PARAMS.layer }));
  }
  if (!isInlineRef(ref) && !isLocalDraft(ref)) {
    const candidate = { ...prev, layout: ref };
    return tooLong(candidate) ? refused(DRAFT_TOO_LONG_MESSAGE) : result(candidate);
  }

  const selection = draft?.selection;
  const previousLayer = parseParams(prev).layer;
  const paired = selection?.current() ?? false;
  const draftLayer = paired ? undefined : draft?.resolveLayer?.(previousLayer);
  const previousLayout = typeof prev.layout === 'string' ? prev.layout : null;
  // The layout stored a draft that does not fit is kept under: the one the link falls back to, or
  // the one the address names.
  const savedLayout =
    fallback ?? (previousLayout !== null && isStoredRef(previousLayout) ? previousLayout : null);
  let candidate: RawSearch = { ...prev, layout: ref };
  if ((tooLarge || tooLong(candidate)) && localDraft) {
    const local = localDraft();
    candidate = { ...candidate, layout: local };
    held = local;
    tooLarge = false;
  }
  if (selection && !paired && draftLayer === undefined && previousLayer >= selection.count) {
    return refused();
  }
  if (selection && paired) {
    const selected: RawSearch = { ...candidate, layer: String(selection.layer) };
    if (selection.layer === DEFAULT_PARAMS.layer) delete selected.layer;
    let acceptedLayer = previousLayer;
    if (!tooLarge && !tooLong(selected)) {
      candidate = selected;
      acceptedLayer = selection.layer;
    } else if (!tooLarge) {
      told.push({ message: LAYER_TOO_LONG_MESSAGE });
    }
    told.push({ settled: acceptedLayer });
    if (
      acceptedLayer !== selection.layer &&
      (tooLarge || previousLayer >= selection.count || tooLong(candidate))
    ) {
      return refused(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : undefined);
    }
  }
  if (draftLayer !== undefined && draftLayer !== previousLayer) {
    const selected: RawSearch = { ...candidate, layer: String(draftLayer) };
    if (draftLayer === DEFAULT_PARAMS.layer) delete selected.layer;
    if (tooLarge || tooLong(selected)) {
      return refused(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : DRAFT_TOO_LONG_MESSAGE);
    }
    candidate = selected;
  }
  if (tooLong(candidate) || tooLarge) {
    const saved = savedRef ?? savedLayout;
    if (saved === null) {
      return refused(tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : DRAFT_TOO_LONG_MESSAGE);
    }
    const localOnly: RawSearch = { ...candidate, layout: saved };
    // A draft's layer index belongs to its own layer order. Keep the previous selection only
    // when the address already named this custom layout; otherwise reopen it on its base layer.
    if (prev.layout === saved && prev.layer !== undefined) localOnly.layer = prev.layer;
    else delete localOnly.layer;
    if (tooLong(localOnly)) return refused(SAVED_TOO_LONG_MESSAGE);
    fallback = saved;
    held = saved;
    told.push({ message: tooLarge ? LAYOUT_TOO_LARGE_MESSAGE : LOCAL_ONLY_TOO_LONG_MESSAGE });
    return result(localOnly);
  }
  if (savedLayout !== null) fallback = savedLayout;
  return result(candidate, draft !== undefined);
}

/**
 * Tell what a write's result says, in its order: the user each message (`say`), a paired selection
 * the layer it landed on, then the draft that it was published. The selection and the draft hear
 * it once the write is over, each in a microtask of its own queued in that order.
 */
export function tell(
  next: NextAnalyzeSearch,
  draft: DraftUpdate | undefined,
  say: (message: string) => void,
): void {
  for (const told of next.told) {
    if ('message' in told) say(told.message);
    else {
      const selection = draft?.selection;
      if (selection) queueMicrotask(() => selection.settled(told.settled));
    }
  }
  if (next.published && draft) queueMicrotask(() => draft.published());
}
