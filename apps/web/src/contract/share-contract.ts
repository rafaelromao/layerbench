/**
 * The share contract: what a link to an Analyze layout or an ordered Compare pair says, and nothing
 * more. A share names the layouts, A before B, and the layer each shows. It carries no analysis
 * setting: the text, the rules, the sample, the case, the space and the heat are the reader's own.
 *
 * A layout is a public one, by its reference (a bundled id, or `community:<id>`), which follows the
 * current published version, or the exact document it was (`inline:<blob>`) when it is custom or
 * edited. A local id (`custom:<id>`) names a document only this browser has, so it is never a share.
 *
 * The one reader and the one writer, for the browser and for the sign-in Worker alike, so this file
 * imports nothing: the Worker checks the shape of a target with it, and leaves the layouts' contents
 * to the browser, which unpacks them before it makes a link and again when it opens one.
 *
 * A target is a router-relative address, `/analyze?layer=2&share=1#layout=inline%3A…`. The query
 * holds the public references and the layers; an inline layout is long, so it lives after the `#`,
 * which a browser never sends to the site. `share=1` marks the contract and its one version.
 */

export type ShareRoute = 'analyze' | 'compare';

/** One layout of a share, and the layer shown on it. */
export interface ShareSide {
  /** A public reference, or `inline:` and the layout document, compressed. */
  ref: string;
  layer: number;
}

export type ShareTarget =
  | { route: 'analyze'; a: ShareSide }
  | { route: 'compare'; a: ShareSide; b: ShareSide };

export type ShareTargetResult = { ok: true; target: ShareTarget } | { ok: false; error: string };

/** Chromium refuses an address of 2 Mi characters; the origin and path take a little of it. */
export const MAX_SHARE_TARGET_CHARS = 2_000_000;

/**
 * The most a stored (short) link keeps: the browser refuses a larger target before it asks, and the
 * Worker refuses it again. A target is printable ASCII, so its characters are its bytes.
 */
export const MAX_STORED_TARGET_CHARS = 48 * 1024;

/** The marker of the contract, and its one value. */
const MARKER = 'share';
const VERSION = '1';
/** Analyze's layers go to 31, as the editor's do. */
const MAX_LAYER = 31;

const INLINE = 'inline:';
/** How a reference names a community layout. `community/ref.ts` makes and reads such references. */
export const COMMUNITY_PREFIX = 'community:';
const PUBLIC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const INLINE_BLOB = /^[A-Za-z0-9_-]+$/;
const ROUTE_PREFIX = /^\/(analyze|compare)\?/;

/** How a link carries a layout whole: `inline:` and the blob `url/inline.ts` packs it in. */
export function inlineRef(blob: string): string {
  return `${INLINE}${blob}`;
}

export function isInlineRef(ref: string): boolean {
  return ref.startsWith(INLINE);
}

/** The blob of a layout a reference carries whole, or null when it carries none. */
export function inlineBlob(ref: string): string | null {
  return isInlineRef(ref) ? ref.slice(INLINE.length) : null;
}

/** Whether `ref` names a bundled or a community layout, by the syntax alone. */
export function isPublicRef(ref: string): boolean {
  const id = ref.startsWith(COMMUNITY_PREFIX) ? ref.slice(COMMUNITY_PREFIX.length) : ref;
  return PUBLIC_ID.test(id) && id.toLowerCase() !== 'index';
}

function isInlineSnapshot(ref: string): boolean {
  const blob = inlineBlob(ref);
  return blob !== null && INLINE_BLOB.test(blob);
}

function isLayer(layer: number): boolean {
  return Number.isInteger(layer) && layer >= 0 && layer <= MAX_LAYER;
}

function entriesOf(params: Record<string, string>): string {
  // Keys are fixed and validated values contain only URL-safe characters except the
  // single reference separator. Avoid form-encoding entire inline layouts again.
  return Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]!.replace(':', '%3A')}`)
    .join('&');
}

/** The one spelling of a target. Throws for what the contract cannot carry. */
export function encodeShareTarget(target: ShareTarget): string {
  const query: Record<string, string> = { [MARKER]: VERSION };
  const fragment: Record<string, string> = {};
  const sides: [ShareSide, string, string][] =
    target.route === 'analyze'
      ? [[target.a, 'layout', 'layer']]
      : [
          [target.a, 'layout', 'layerA'],
          [target.b, 'b', 'layerB'],
        ];
  for (const [side, key, layerKey] of sides) {
    if (!isLayer(side.layer)) throw new Error('A selected layer cannot be shared.');
    if (side.layer > 0) query[layerKey] = String(side.layer);
    if (isInlineRef(side.ref)) {
      if (!isInlineSnapshot(side.ref)) throw new Error('A layout snapshot cannot be shared.');
      fragment[key] = side.ref;
    } else {
      if (!isPublicRef(side.ref))
        throw new Error('Only public layouts and layout snapshots can be shared.');
      query[key] = side.ref;
    }
  }
  const hash = entriesOf(fragment);
  const encoded = `/${target.route}?${entriesOf(query)}${hash ? `#${hash}` : ''}`;
  if (encoded.length > MAX_SHARE_TARGET_CHARS)
    throw new Error('The share link is too large. Shorten the layout and retry.');
  return encoded;
}

const invalid = (error: string): ShareTargetResult => ({ ok: false, error });

function parseEntries(raw: string): [string, string][] {
  return raw === '' ? [] : [...new URLSearchParams(raw)];
}

function parseFragment(raw: string): [string, string][] {
  // Only inline references belong here. Keep the general parser for malformed fields
  // so they get the same diagnostics. The final round trip still checks spelling/order.
  if (!raw || raw.indexOf('&') !== raw.lastIndexOf('&')) return parseEntries(raw);
  const prefix = '=inline%3A';
  const entries: [string, string][] = [];
  for (const field of raw.split('&')) {
    const separator = field.indexOf('=');
    if (separator < 0 || !field.startsWith(prefix, separator)) return parseEntries(raw);
    entries.push([field.slice(0, separator), INLINE + field.slice(separator + prefix.length)]);
  }
  return entries;
}

function repeated(entries: [string, string][]): boolean {
  return new Set(entries.map(([key]) => key)).size !== entries.length;
}

/**
 * Read a target, or say why it is not one. Strict by design: an unknown or repeated field, a layer
 * or a reference that is not exactly what `encodeShareTarget` writes, and any spelling but its own
 * are refused, so a stored or pasted target is only ever what this contract made.
 */
export function parseShareTarget(target: string): ShareTargetResult {
  if (target.length > MAX_SHARE_TARGET_CHARS)
    return invalid('The share link is too large. Ask for a smaller one.');
  if (!/^[!-~]+$/.test(target)) return invalid('This share link contains an invalid character.');
  const match = ROUTE_PREFIX.exec(target);
  if (!match) return invalid('Share links only support Analyze and Compare.');
  const route = match[1] as ShareRoute;
  const rest = target.slice(match[0].length);
  const hashAt = rest.indexOf('#');
  const queryEntries = parseEntries(hashAt < 0 ? rest : rest.slice(0, hashAt));
  const fragmentEntries = hashAt < 0 ? [] : parseFragment(rest.slice(hashAt + 1));

  const layerKeys = route === 'analyze' ? ['layer'] : ['layerA', 'layerB'];
  const layoutKeys = route === 'analyze' ? ['layout'] : ['layout', 'b'];
  const queryKeys = new Set([MARKER, ...layerKeys, ...layoutKeys]);
  const fragmentKeys = new Set(layoutKeys);
  if (
    queryEntries.some(([key]) => !queryKeys.has(key)) ||
    fragmentEntries.some(([key]) => !fragmentKeys.has(key))
  )
    return invalid(
      'This share link has unsupported fields: a share link carries layouts and layers only. Create a new link.',
    );
  if (repeated(queryEntries) || repeated(fragmentEntries))
    return invalid('This share link repeats a field. Create a new link.');

  const query = Object.fromEntries(queryEntries);
  const fragment = Object.fromEntries(fragmentEntries);
  if (query[MARKER] !== VERSION) return invalid('This share link uses an unsupported version.');

  const layers: Record<string, number> = {};
  for (const key of layerKeys) {
    const value = query[key];
    if (value === undefined) {
      layers[key] = 0;
      continue;
    }
    const layer = /^[1-9]\d?$/.test(value) ? Number(value) : Number.NaN;
    if (!isLayer(layer)) return invalid('This share link names a layer that does not exist.');
    layers[key] = layer;
  }

  const refs: Record<string, string> = {};
  for (const [index, key] of layoutKeys.entries()) {
    const name = index === 0 ? 'Layout A' : 'Layout B';
    const inQuery = query[key];
    const inFragment = fragment[key];
    if (inQuery !== undefined && inFragment !== undefined)
      return invalid(`This share link names ${name} twice. Create a new link.`);
    const ref = inQuery ?? inFragment;
    if (ref === undefined) return invalid(`This share link is missing ${name}.`);
    if (inFragment !== undefined) {
      if (!isInlineSnapshot(ref)) return invalid(`The snapshot of ${name} is malformed.`);
    } else if (isInlineRef(ref)) {
      return invalid('Layout snapshots must be kept in the URL fragment.');
    } else if (!isPublicRef(ref)) {
      return invalid(`${name} is not a public layout, so a link cannot name it.`);
    }
    refs[key] = ref;
  }

  const a: ShareSide = { ref: refs.layout as string, layer: layers[layerKeys[0] as string] ?? 0 };
  const read: ShareTarget =
    route === 'analyze'
      ? { route, a }
      : { route, a, b: { ref: refs.b as string, layer: layers.layerB ?? 0 } };
  if (encodeShareTarget(read) !== target)
    return invalid('This share link is not canonical. Create a new link.');
  return { ok: true, target: read };
}
