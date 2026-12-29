import { bundledLayout } from '@layerbench/core';
import { isCommunityRef } from '../community/ref.js';
import {
  inlineBlob,
  MAX_SHARE_TARGET_CHARS,
  MAX_STORED_TARGET_CHARS,
  parseShareTarget,
  type ShareSide,
  type ShareTarget,
  type ShareTargetResult,
} from '../contract/share-contract.js';
import { decodeInline, MAX_INLINE_BYTES } from './inline.js';
import type { RawSearch } from './params.js';

/**
 * The browser's half of the share contract: the long link on this site, the check of what a share
 * holds, and the view it opens. The contract itself (`share-contract.ts`) is shared with the Worker.
 */

// The snapshot format also used share=1. Keep this exception on reads only.
// Future incompatible formats need a distinct version.
const legacySettings = new Set([
  'case',
  'corpus',
  'corpus2',
  'heat',
  'mix',
  'off',
  'rules',
  'sample',
  'space',
  'text',
]);

function readShareTarget(path: string): ShareTargetResult {
  if (path.length > MAX_SHARE_TARGET_CHARS || !/^[!-~]+$/.test(path)) return parseShareTarget(path);
  const match = /^(\/(?:analyze|compare)\?)([^#]*)(?:#([^#]+))?$/.exec(path);
  // An empty field must not disappear along with the last discarded setting.
  if (!match || /[?#&]&|&(?:#|$)/.test(path)) return parseShareTarget(path);
  const [, prefix, query, fragment] = match;
  // Remove fields only after checking for duplicates, including explicit first layers.
  const fields = query!.split('&');
  const snapshots = fragment?.split('&') ?? [];
  const names = (entries: string[]) => new Set(entries.map((field) => field.split('=', 1)[0]!));
  const keys = names(fields);
  if (keys.size !== fields.length || names(snapshots).size !== snapshots.length)
    return parseShareTarget(path);

  // The old Compare writer could spell out layer zero. The current format omits it.
  const legacyCompare = prefix === '/compare?' && keys.has('corpus');
  const search = fields
    .filter((field) => {
      if (legacyCompare && (field === 'layerA=0' || field === 'layerB=0')) return false;
      return !legacySettings.has(field.split('=', 1)[0]!);
    })
    .join('&');
  const hash = snapshots.filter((field) => !field.startsWith('rulesSnapshot=')).join('&');
  return parseShareTarget(prefix + search + (hash ? `#${hash}` : ''));
}

function basePath(baseUrl: string, origin: string): string {
  const { pathname } = new URL(baseUrl, origin);
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/** The long link of a target (`/analyze?…`): this site's address for it, which needs no sign-in. */
export function shareLink(
  path: string,
  origin: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  return `${origin}${basePath(baseUrl, origin)}${path.slice(1)}`;
}

/**
 * The target an address holds: the long link, absolute or as the router has it. It must be on this
 * site (the origin and the base path), without credentials, and an Analyze or Compare address. A
 * static host serves a route's directory with a slash after it; that is the same address.
 */
export function shareTargetFromHref(
  href: string,
  origin: string,
  baseUrl: string = import.meta.env.BASE_URL,
): ShareTargetResult {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return { ok: false, error: 'This share link is not a valid address.' };
  }
  if (url.origin !== new URL(origin).origin || url.username || url.password)
    return { ok: false, error: 'Share links must stay on this LayerBench site.' };
  const base = basePath(baseUrl, origin);
  if (!url.pathname.startsWith(base))
    return { ok: false, error: 'Share links must stay on this LayerBench site.' };
  const route = url.pathname.slice(base.length).replace(/\/$/, '');
  return readShareTarget(`/${route}${url.search}${url.hash}`);
}

/** What a share opens in the app: its layouts and layers, which are all it carries. */
export function openedSearch(target: ShareTarget): RawSearch {
  const search: RawSearch = { layout: target.a.ref };
  if (target.route === 'compare') search.b = target.b.ref;
  const layers: [string, ShareSide][] =
    target.route === 'analyze'
      ? [['layer', target.a]]
      : [
          ['layerA', target.a],
          ['layerB', target.b],
        ];
  for (const [key, side] of layers) if (side.layer > 0) search[key] = String(side.layer);
  return search;
}

/** How many layers the layout a side names has, or null where only opening it can tell. */
async function layerCount(
  ref: string,
  name: string,
): Promise<{ count: number | null } | { error: string }> {
  const blob = inlineBlob(ref);
  if (blob !== null) {
    const decoded = await decodeInline(blob, MAX_INLINE_BYTES, true);
    if (decoded.ok) return { count: decoded.layout.layers.length };
    return {
      error:
        decoded.error === 'inline layout too large'
          ? `The snapshot of ${name} exceeds the 2 MB limit. Shorten its description or remove some content, then share again.`
          : `The snapshot of ${name} is not a layout this site can open.`,
    };
  }
  if (isCommunityRef(ref)) return { count: null };
  const layout = bundledLayout(ref);
  return layout
    ? { count: layout.layers.length }
    : { error: `${name} names a layout, ${ref}, that this site does not have.` };
}

/**
 * A parsed share, checked down to its layouts: each snapshot unpacked under a bound as the canonical
 * document it must be, each bundled layout found, and each layer there. The Worker leaves all this
 * to the browser, which does it before a short link is made and again once one is opened.
 */
async function verifyLayouts(target: ShareTarget): Promise<ShareTargetResult> {
  const sides: [string, ShareSide][] =
    target.route === 'analyze'
      ? [['the layout', target.a]]
      : [
          ['Layout A', target.a],
          ['Layout B', target.b],
        ];
  for (const [name, side] of sides) {
    const found = await layerCount(side.ref, name);
    if ('error' in found) return { ok: false, error: found.error };
    if (found.count !== null && side.layer >= found.count)
      return { ok: false, error: `This share link names a layer ${name} does not have.` };
  }
  return { ok: true, target };
}

/** A short link returned by the Worker. Bound the original record before discarding settings. */
export async function openStoredShare(path: string): Promise<ShareTargetResult> {
  if (path.length > MAX_STORED_TARGET_CHARS)
    return { ok: false, error: 'The stored share link is too large.' };
  // The snapshot Worker accepted both directory and slashless route names.
  const parsed = readShareTarget(path.replace(/^(\/(?:analyze|compare))\/\?/, '$1?'));
  return parsed.ok ? verifyLayouts(parsed.target) : parsed;
}

/** Check a newly generated link before publication, accepting only the current format. */
export async function verifyShareTarget(path: string): Promise<ShareTargetResult> {
  const parsed = parseShareTarget(path);
  return parsed.ok ? verifyLayouts(parsed.target) : parsed;
}

/** The share an address holds, as a long link opened in the browser: read and checked. */
export async function openShareAddress(
  href: string,
  origin: string,
  baseUrl: string = import.meta.env.BASE_URL,
): Promise<ShareTargetResult> {
  const parsed = shareTargetFromHref(href, origin, baseUrl);
  return parsed.ok ? verifyLayouts(parsed.target) : parsed;
}
