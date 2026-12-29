import type { LayoutSource } from './open.js';

/**
 * The drafts this tab made: each inline link of unsaved edits it wrote, and the custom layout or
 * the variant it is an edit of, or null for a layout never saved. Saving a draft saves that layout
 * rather than a copy beside it, and opening the link again — a reload, Back — still shows the edits
 * as unsaved. Only this tab knows, and it keeps knowing across a reload. Anywhere else the link is
 * known by the id it carries, the custom layout's (`writeDraft`): where that layout is saved, it is
 * that layout with edits not saved; elsewhere, a layout of its own, until storage has it
 * (`recognize`).
 */
export interface Drafts {
  /** The custom layout or variant a draft is an edit of, null for one never saved; undefined if not a draft. */
  originOf(ref: string): string | null | undefined;
  /** The bundled or community layout a draft of one never saved was made from; null if none. */
  sourceOf(ref: string): LayoutSource | null;
  /** The version of what is stored a draft was made from, which saving it is weighed against. */
  shaOf(ref: string): string | null;
  /** For a draft of a variant, the layout it is a variant of; null for any other. */
  baseOf(ref: string): string | null;
  /**
   * For a draft of a layout that is none of these, as one from someone's link, the link it was
   * opened by; null for any other, and where that is not known.
   */
  fromOf(ref: string): string | null;
  remember(
    ref: string,
    storedId: string | null,
    source?: LayoutSource | null,
    sha?: string | null,
    base?: string | null,
    from?: string | null,
  ): void;
  /** No longer a draft: what it holds was saved, so opening it again is opening what is stored. */
  forget(ref: string): void;
}

const STORE_KEY = 'layerbench:origins';

interface Origin {
  storedId: string | null;
  source: LayoutSource | null;
  sha?: string;
  base?: string;
  from?: string;
}

type Kept = string | null | Origin;
/** Drafts kept; the oldest are forgotten first. */
const KEEP = 30;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Drafts kept in `store`, the tab's session storage in the app. One that cannot be read or written —
 * full, or blocked — still keeps them in memory until the tab closes.
 */
export function webDrafts(store: Store | null, keep = KEEP): Drafts {
  // A draft's custom layout alone, as tabs kept them first, or with what it was made from.
  let byRef: Record<string, Kept> = {};
  try {
    const parsed = JSON.parse(store?.getItem(STORE_KEY) ?? 'null') as unknown;
    if (parsed && typeof parsed === 'object') byRef = parsed as Record<string, Kept>;
  } catch {
    // Nothing readable was kept: no drafts.
  }
  const kept = (ref: string): Origin => {
    const k = byRef[ref];
    return k !== null && typeof k === 'object' ? k : { storedId: k ?? null, source: null };
  };
  const save = () => {
    try {
      store?.setItem(STORE_KEY, JSON.stringify(byRef));
    } catch {
      // Storage full or blocked: the drafts are still known until the tab closes.
    }
  };
  return {
    originOf: (ref) => (ref in byRef ? kept(ref).storedId : undefined),
    sourceOf: (ref) => (ref in byRef ? kept(ref).source : null),
    shaOf: (ref) => (ref in byRef ? (kept(ref).sha ?? null) : null),
    baseOf: (ref) => (ref in byRef ? (kept(ref).base ?? null) : null),
    fromOf: (ref) => (ref in byRef ? (kept(ref).from ?? null) : null),
    remember(ref, storedId, source = null, sha = null, base = null, from = null) {
      const { [ref]: _old, ...rest } = byRef;
      const value: Kept =
        source || sha || base || from
          ? {
              storedId,
              source,
              ...(sha && { sha }),
              ...(base && { base }),
              ...(from && { from }),
            }
          : storedId;
      byRef = Object.fromEntries(Object.entries({ ...rest, [ref]: value }).slice(-keep));
      save();
    },
    forget(ref) {
      if (!(ref in byRef)) return;
      const { [ref]: _gone, ...rest } = byRef;
      byRef = rest;
      save();
    },
  };
}

/** The drafts of this browser tab, kept in its session storage. */
export function tabDrafts(): Drafts {
  let store: Store | null = null;
  try {
    store = window.sessionStorage;
  } catch {
    // Site data blocked: the drafts live in memory only.
  }
  return webDrafts(store);
}
