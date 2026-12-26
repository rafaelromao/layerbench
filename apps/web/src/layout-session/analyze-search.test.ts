import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../state/toasts.js';
import type { RawSearch } from '../url/params.js';
import { fallbackForWrite, nextAnalyzeSearch } from './analyze-search.js';
import { RouterLink } from './router-link.js';
import type { DraftUpdate } from './session.js';

/**
 * What one write of the link makes of the Analyze address. Each row was first run through the
 * router's link as it was before `nextAnalyzeSearch` was taken out of it, and its outcome written
 * down here; the router's link and the function must both keep giving it.
 */

/** What the user is told, by the name a row gives it. */
const MESSAGES: Record<string, string> = {
  DRAFT_TOO_LONG:
    'The draft URL would be too long. Your edit is still in the editor; shorten the layout description.',
  TOO_LARGE:
    'The layout snapshot exceeds the 2 MB limit. Shorten the layout description, then share again.',
  LOCAL_ONLY:
    'This layout is open on this device only because the shared URL would be too long. Shorten the layout description, then share again.',
  LAYER_TOO_LONG: 'This layer change would make the URL too long. Choose a smaller layout.',
  SAVED_TOO_LONG:
    'Even the saved layout reference would make the analysis URL too long. Shorten the layout description, then try again.',
};
const said = (text: string) =>
  `say ${Object.keys(MESSAGES).find((name) => MESSAGES[name] === text) ?? text}`;

/** A draft update as a row describes it. */
interface DraftSpec {
  published?: true;
  /** What `resolveLayer` answers; absent, the update has none. */
  resolveLayer?: number | 'nothing';
  selection?: { layer: number; count: number; current: boolean };
}

interface Row {
  name: string;
  prev: RawSearch;
  write: {
    ref: string;
    how: 'edit' | 'open';
    savedRef?: string;
    tooLarge?: boolean;
    draft?: DraftSpec;
    /** The reference a local-draft maker returns; absent, the write has none. */
    localDraft?: string;
  };
  /** A custom layout the link opened before this write, which it falls back to. */
  opened?: string;
  /** The searches the address cannot take; by default, none. */
  tooLong?: (search: RawSearch) => boolean;
  expected: Outcome;
}

interface Outcome {
  /** What the address holds afterwards; `unchanged` is a refusal. */
  search: RawSearch | 'unchanged';
  /** The reference the link holds afterwards. */
  ref: string;
  /**
   * Everything the write did besides, in order: the draft's callbacks (`current`, `resolve <layer>`,
   * `local`), each message told (`say <name>`), each report queued for after the write (`queued`),
   * then the reports as they run (`settled <layer>`, `published`).
   */
  calls: string[];
  /** What a next draft that does not fit falls back to: the custom layout the link knows. */
  fallback: string | null;
}

const PREV: RawSearch = { layout: 'qwerty', corpus: 'en-general', layer: '2', padding: 'p' };
const layout =
  (...refs: string[]) =>
  (search: RawSearch) =>
    refs.includes(search.layout ?? '');
const everything = () => true;

const INLINE: RawSearch = { ...PREV, layout: 'inline:A' };
const withLayer = (search: RawSearch, layer: string | undefined): RawSearch => {
  const out = { ...search, layer };
  if (layer === undefined) delete out.layer;
  return out;
};

const ROWS: Row[] = [
  {
    name: 'a layout picked starts on its first layer, the rest read again, whatever its length',
    prev: PREV,
    write: { ref: 'colemak', how: 'open' },
    tooLong: everything,
    expected: {
      search: { layout: 'colemak', corpus: 'en-general' },
      ref: 'colemak',
      calls: [],
      fallback: null,
    },
  },
  {
    name: 'an edit to a reference that is no draft replaces it, the layer kept',
    prev: PREV,
    write: { ref: 'colemak', how: 'edit' },
    expected: { search: { ...PREV, layout: 'colemak' }, ref: 'colemak', calls: [], fallback: null },
  },
  {
    name: 'an edit to a custom layout replaces it, and is what a later draft falls back to',
    prev: PREV,
    write: { ref: 'custom:mine', how: 'edit', tooLarge: true },
    expected: {
      search: { ...PREV, layout: 'custom:mine' },
      ref: 'custom:mine',
      calls: [],
      fallback: 'custom:mine',
    },
  },
  {
    name: 'an edit to a reference that is no draft and does not fit is refused',
    prev: PREV,
    write: { ref: 'colemak', how: 'edit' },
    tooLong: layout('colemak'),
    expected: { search: 'unchanged', ref: 'qwerty', calls: ['say DRAFT_TOO_LONG'], fallback: null },
  },
  {
    name: 'a draft that fits replaces the layout, the layer kept, nothing to report',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit' },
    expected: { search: INLINE, ref: 'inline:A', calls: [], fallback: null },
  },
  {
    name: 'a draft that fits reports it was published',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true } },
    expected: { search: INLINE, ref: 'inline:A', calls: ['queued', 'published'], fallback: null },
  },
  {
    name: 'a local draft is a draft too',
    prev: PREV,
    write: { ref: 'local-draft:L', how: 'edit', draft: { published: true } },
    expected: {
      search: { ...PREV, layout: 'local-draft:L' },
      ref: 'local-draft:L',
      calls: ['queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft goes to the layer it resolves the address to',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true, resolveLayer: 3 } },
    expected: {
      search: withLayer(INLINE, '3'),
      ref: 'inline:A',
      calls: ['resolve 2', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft that resolves the first layer names none',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true, resolveLayer: 0 } },
    expected: {
      search: withLayer(INLINE, undefined),
      ref: 'inline:A',
      calls: ['resolve 2', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft that resolves the layer already named leaves it',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true, resolveLayer: 2 } },
    expected: {
      search: INLINE,
      ref: 'inline:A',
      calls: ['resolve 2', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft whose resolved layer does not fit is refused',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true, resolveLayer: 3 } },
    tooLong: (search) => search.layer === '3',
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['resolve 2', 'say DRAFT_TOO_LONG'],
      fallback: null,
    },
  },
  {
    name: 'a draft too large to move to its resolved layer is refused as too large',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      tooLarge: true,
      draft: { published: true, resolveLayer: 3 },
    },
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['resolve 2', 'say TOO_LARGE'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection still current lands on its layer with the draft, and settles there',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, resolveLayer: 3, selection: { layer: 1, count: 4, current: true } },
    },
    expected: {
      search: withLayer(INLINE, '1'),
      ref: 'inline:A',
      calls: ['current', 'queued', 'queued', 'settled 1', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection of the first layer names none',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, selection: { layer: 0, count: 4, current: true } },
    },
    expected: {
      search: withLayer(INLINE, undefined),
      ref: 'inline:A',
      calls: ['current', 'queued', 'queued', 'settled 0', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection that does not fit settles on the layer named, the draft landing there',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    tooLong: (search) => search.layer === '1',
    expected: {
      search: INLINE,
      ref: 'inline:A',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'queued', 'settled 2', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection whose draft does not fit on either layer is refused',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    tooLong: layout('inline:A'),
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: "a paired selection that does not fit, past the draft's layers, is refused",
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, selection: { layer: 1, count: 2, current: true } },
    },
    tooLong: (search) => search.layer === '1',
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection with a draft too large is refused as too large',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      tooLarge: true,
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'queued', 'say TOO_LARGE', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection of the layer named, with a draft too large and nothing to fall back to, is refused',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      tooLarge: true,
      draft: { published: true, selection: { layer: 2, count: 4, current: true } },
    },
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'queued', 'say TOO_LARGE', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: "a selection no longer current, the named layer past the draft's and unresolved, is refused silently",
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: {
        published: true,
        resolveLayer: 'nothing',
        selection: { layer: 1, count: 2, current: false },
      },
    },
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'resolve 2'],
      fallback: null,
    },
  },
  {
    name: "a selection no longer current, the named layer within the draft's, lands with the layer kept",
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: {
        published: true,
        resolveLayer: 'nothing',
        selection: { layer: 1, count: 4, current: false },
      },
    },
    expected: {
      search: INLINE,
      ref: 'inline:A',
      calls: ['current', 'resolve 2', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: "a selection no longer current, the named layer past the draft's but resolved, lands on the layer resolved",
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: {
        published: true,
        resolveLayer: 1,
        selection: { layer: 1, count: 2, current: false },
      },
    },
    expected: {
      search: withLayer(INLINE, '1'),
      ref: 'inline:A',
      calls: ['current', 'resolve 2', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft that fits is not kept in the tab, though it could be',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      localDraft: 'local-draft:L',
      draft: { published: true },
    },
    expected: { search: INLINE, ref: 'inline:A', calls: ['queued', 'published'], fallback: null },
  },
  {
    name: 'a draft too large is kept in the tab when it can be',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      tooLarge: true,
      localDraft: 'local-draft:L',
      draft: { published: true },
    },
    expected: {
      search: { ...PREV, layout: 'local-draft:L' },
      ref: 'local-draft:L',
      calls: ['local', 'queued', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft too long is kept in the tab when it can be, its paired selection with it',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      localDraft: 'local-draft:L',
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    tooLong: layout('inline:A'),
    expected: {
      search: { ...PREV, layout: 'local-draft:L', layer: '1' },
      ref: 'local-draft:L',
      calls: ['current', 'local', 'queued', 'queued', 'settled 1', 'published'],
      fallback: null,
    },
  },
  {
    name: 'a draft too long falls back to the custom layout it is of, on its first layer',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:saved', draft: { published: true } },
    tooLong: layout('inline:A'),
    expected: {
      search: { layout: 'custom:saved', corpus: 'en-general', padding: 'p' },
      ref: 'custom:saved',
      calls: ['say LOCAL_ONLY'],
      fallback: 'custom:saved',
    },
  },
  {
    name: 'a draft too large falls back to the custom layout it is of, as too large',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:saved', tooLarge: true },
    expected: {
      search: { layout: 'custom:saved', corpus: 'en-general', padding: 'p' },
      ref: 'custom:saved',
      calls: ['say TOO_LARGE'],
      fallback: 'custom:saved',
    },
  },
  {
    name: 'a draft too long falls back to the custom layout the address names, on the layer named',
    prev: { ...PREV, layout: 'custom:saved' },
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:saved' },
    tooLong: layout('inline:A'),
    expected: {
      search: { ...PREV, layout: 'custom:saved' },
      ref: 'custom:saved',
      calls: ['say LOCAL_ONLY'],
      fallback: 'custom:saved',
    },
  },
  {
    name: 'a draft too long with no custom layout given falls back to the one the address names',
    prev: { ...PREV, layout: 'custom:mine' },
    write: { ref: 'inline:A', how: 'edit' },
    tooLong: layout('inline:A'),
    expected: {
      search: { ...PREV, layout: 'custom:mine' },
      ref: 'custom:mine',
      calls: ['say LOCAL_ONLY'],
      fallback: 'custom:mine',
    },
  },
  {
    name: 'a draft of a variant too long falls back to the variant the address names',
    prev: { ...PREV, layout: 'variant:v' },
    write: { ref: 'inline:A', how: 'edit' },
    tooLong: layout('inline:A'),
    expected: {
      search: { ...PREV, layout: 'variant:v' },
      ref: 'variant:v',
      calls: ['say LOCAL_ONLY'],
      fallback: 'variant:v',
    },
  },
  {
    name: 'a draft too long whose custom layout does not fit either is refused',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:saved' },
    tooLong: layout('inline:A', 'custom:saved'),
    expected: { search: 'unchanged', ref: 'qwerty', calls: ['say SAVED_TOO_LONG'], fallback: null },
  },
  {
    name: 'a draft too long with nothing to fall back to is refused',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', draft: { published: true } },
    tooLong: layout('inline:A'),
    expected: { search: 'unchanged', ref: 'qwerty', calls: ['say DRAFT_TOO_LONG'], fallback: null },
  },
  {
    name: 'a draft too large with nothing to fall back to is refused as too large',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', tooLarge: true },
    expected: { search: 'unchanged', ref: 'qwerty', calls: ['say TOO_LARGE'], fallback: null },
  },
  {
    name: 'a draft that fits keeps the custom layout the link opened to fall back to',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'inline:A', how: 'edit' },
    expected: { search: INLINE, ref: 'inline:A', calls: [], fallback: 'custom:saved' },
  },
  {
    name: 'a draft too long falls back to the custom layout the link opened',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'inline:A', how: 'edit' },
    tooLong: layout('inline:A'),
    expected: {
      search: { layout: 'custom:saved', corpus: 'en-general', padding: 'p' },
      ref: 'custom:saved',
      calls: ['say LOCAL_ONLY'],
      fallback: 'custom:saved',
    },
  },
  {
    name: 'a custom layout given replaces the one the link opened to fall back to',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:renamed' },
    expected: { search: INLINE, ref: 'inline:A', calls: [], fallback: 'custom:renamed' },
  },
  {
    name: 'a layout picked forgets the custom layout the link opened',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'colemak', how: 'open' },
    expected: {
      search: { layout: 'colemak', corpus: 'en-general' },
      ref: 'colemak',
      calls: [],
      fallback: null,
    },
  },
  {
    name: 'a custom layout written becomes the one to fall back to',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'custom:other', how: 'edit' },
    expected: {
      search: { ...PREV, layout: 'custom:other' },
      ref: 'custom:other',
      calls: [],
      fallback: 'custom:other',
    },
  },
  {
    name: 'a variant written becomes the one to fall back to',
    prev: PREV,
    opened: 'custom:saved',
    write: { ref: 'variant:v', how: 'edit' },
    expected: {
      search: { ...PREV, layout: 'variant:v' },
      ref: 'variant:v',
      calls: [],
      fallback: 'variant:v',
    },
  },
  {
    name: 'a paired selection of the layer named, too long, says so before falling back',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      savedRef: 'custom:saved',
      draft: { published: true, selection: { layer: 2, count: 4, current: true } },
    },
    tooLong: layout('inline:A'),
    expected: {
      search: { layout: 'custom:saved', corpus: 'en-general', padding: 'p' },
      ref: 'custom:saved',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'say LOCAL_ONLY', 'settled 2'],
      fallback: 'custom:saved',
    },
  },
  {
    name: 'a paired selection too long on both, with a custom layout given, is refused before any fallback',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      savedRef: 'custom:saved',
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    tooLong: layout('inline:A'),
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection with a draft too large, a custom layout given, is refused as too large',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      savedRef: 'custom:saved',
      tooLarge: true,
      draft: { published: true, selection: { layer: 1, count: 4, current: true } },
    },
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'queued', 'say TOO_LARGE', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: 'a draft that fits takes the custom layout the address named as the one to fall back to',
    prev: { ...PREV, layout: 'custom:mine' },
    write: { ref: 'inline:A', how: 'edit' },
    expected: { search: INLINE, ref: 'inline:A', calls: [], fallback: 'custom:mine' },
  },
  {
    name: 'a custom layout given is not taken to fall back to by a link that falls back to none',
    prev: PREV,
    write: { ref: 'inline:A', how: 'edit', savedRef: 'custom:saved' },
    expected: { search: INLINE, ref: 'inline:A', calls: [], fallback: null },
  },
  {
    name: 'a draft whose reference in the tab is still too long is refused',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      localDraft: 'local-draft:L',
      draft: { published: true },
    },
    tooLong: layout('inline:A', 'local-draft:L'),
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['local', 'say DRAFT_TOO_LONG'],
      fallback: null,
    },
  },
  {
    name: 'an edit to a reference that is no draft takes no custom layout given',
    prev: PREV,
    write: { ref: 'colemak', how: 'edit', savedRef: 'custom:saved' },
    expected: { search: { ...PREV, layout: 'colemak' }, ref: 'colemak', calls: [], fallback: null },
  },
  {
    name: 'a paired selection of the layer named, too long, says so before refusing a custom layout too long',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      savedRef: 'custom:saved',
      draft: { published: true, selection: { layer: 2, count: 4, current: true } },
    },
    tooLong: layout('inline:A', 'custom:saved'),
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'say SAVED_TOO_LONG', 'settled 2'],
      fallback: null,
    },
  },
  {
    name: 'a paired selection of the layer named, too long, says so before refusing with nothing to fall back to',
    prev: PREV,
    write: {
      ref: 'inline:A',
      how: 'edit',
      draft: { published: true, selection: { layer: 2, count: 4, current: true } },
    },
    tooLong: layout('inline:A'),
    expected: {
      search: 'unchanged',
      ref: 'qwerty',
      calls: ['current', 'say LAYER_TOO_LONG', 'queued', 'say DRAFT_TOO_LONG', 'settled 2'],
      fallback: null,
    },
  },
];

/** The reference of a draft that never fits, written after each row to see what it falls back to. */
const PROBE = 'inline:probe';

function draftOf(spec: DraftSpec | undefined, calls: string[]): DraftUpdate | undefined {
  if (!spec) return undefined;
  const update: DraftUpdate = {
    published: () => calls.push('published'),
  };
  if (spec.resolveLayer !== undefined) {
    const answer = spec.resolveLayer;
    update.resolveLayer = (previous) => {
      calls.push(`resolve ${previous}`);
      return answer === 'nothing' ? undefined : answer;
    };
  }
  if (spec.selection) {
    const { layer, count, current } = spec.selection;
    update.selection = {
      layer,
      count,
      current: () => {
        calls.push('current');
        return current;
      },
      settled: (accepted) => calls.push(`settled ${accepted}`),
    };
  }
  return update;
}

function localDraftOf(ref: string | undefined, calls: string[]): (() => string) | undefined {
  if (ref === undefined) return undefined;
  return () => {
    calls.push('local');
    return ref;
  };
}

const budgetOf = (row: Row) => (search: RawSearch) =>
  search.layout === PROBE || (row.tooLong?.(search) ?? false);

/** The router's link, on an address that takes what the link's update makes of it at once. */
async function throughRouterLink(row: Row): Promise<Outcome> {
  const calls: string[] = [];
  vi.spyOn(toast, 'error').mockImplementation((text) => {
    calls.push(said(text));
  });
  const queue = globalThis.queueMicrotask;
  vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => {
    calls.push('queued');
    queue(callback);
  });
  let address = row.prev;
  let apply = true;
  let returned: RawSearch | undefined;
  const link = new RouterLink(
    row.prev.layout ?? '',
    row.prev,
    (opts) => {
      if (!apply) return;
      const update = opts.search as unknown as (prev: RawSearch) => RawSearch;
      returned = update(address);
      address = returned;
    },
    budgetOf(row),
  );
  if (row.opened !== undefined) {
    // Opened, the custom layout carried in the address as it is: the link falls back to it.
    apply = false;
    link.openSaved(row.opened, { ref: row.prev.layout ?? '', tooLarge: false });
    apply = true;
  }
  const { ref, how, savedRef, tooLarge, draft, localDraft } = row.write;
  link.write(ref, how, savedRef, tooLarge, draftOf(draft, calls), localDraftOf(localDraft, calls));
  const search = returned === row.prev ? 'unchanged' : (returned as RawSearch);
  const held = link.current();
  await Promise.resolve();
  vi.restoreAllMocks();
  vi.spyOn(toast, 'error').mockImplementation(() => {});
  const before = address;
  link.write(PROBE, 'edit');
  const fallback = address === before ? null : (address.layout ?? null);
  return { search, ref: held, calls, fallback };
}

/** The function, as a link uses it: the fallback the write leaves, then the address it reads. */
function throughTheFunction(row: Row): Outcome {
  const calls: string[] = [];
  const tooLong = budgetOf(row);
  const { ref, how, savedRef, tooLarge, draft, localDraft } = row.write;
  const write = {
    ref,
    how,
    savedRef,
    tooLarge,
    draft: draftOf(draft, calls),
    localDraft: localDraftOf(localDraft, calls),
  };
  const fallback = fallbackForWrite(row.opened ?? null, write);
  const next = nextAnalyzeSearch(row.prev, { ...write, fallback }, tooLong);
  const reports: string[] = [];
  for (const told of next.told) {
    if ('message' in told) calls.push(said(told.message));
    else {
      calls.push('queued');
      reports.push(`settled ${told.settled}`);
    }
  }
  if (next.published) {
    calls.push('queued');
    reports.push('published');
  }
  const probe = { ref: PROBE, how: 'edit' as const };
  const after = nextAnalyzeSearch(
    next.search,
    { ...probe, fallback: fallbackForWrite(next.fallback, probe) },
    tooLong,
  );
  return {
    search: next.search === row.prev ? 'unchanged' : next.search,
    ref: next.ref,
    calls: [...calls, ...reports],
    fallback: after.search === next.search ? null : (after.search.layout ?? null),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('One write of the link, as the function makes it', () => {
  it.each(ROWS)('$name', (row) => {
    expect(throughTheFunction(row)).toEqual(row.expected);
  });
});

describe('One write of the link, through the router', () => {
  it.each(ROWS)('$name', async (row) => {
    expect(await throughRouterLink(row)).toEqual(row.expected);
  });

  it('knows each search it writes for its own when it lands, and nothing it refuses', () => {
    vi.spyOn(toast, 'error').mockImplementation(() => {});
    for (const row of ROWS) {
      let returned: RawSearch | undefined;
      let apply = false;
      const link = new RouterLink(
        row.prev.layout ?? '',
        row.prev,
        (opts) => {
          if (!apply) return;
          const update = opts.search as unknown as (prev: RawSearch) => RawSearch;
          returned = update(row.prev);
        },
        budgetOf(row),
      );
      if (row.opened !== undefined) {
        link.openSaved(row.opened, { ref: row.prev.layout ?? '', tooLarge: false });
      }
      apply = true;
      const { ref, how, savedRef, tooLarge, draft, localDraft } = row.write;
      link.write(ref, how, savedRef, tooLarge, draftOf(draft, []), localDraftOf(localDraft, []));
      expect(link.acknowledge(returned as RawSearch), row.name).toBe(returned !== row.prev);
    }
  });
});
