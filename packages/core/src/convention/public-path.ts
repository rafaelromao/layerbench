import { isDocumentId } from '../storage/ids.js';

/**
 * The readable public addresses of a layout and of a comparison, one parser and one serializer for
 * the app and for the static catalog that publishes their pages:
 *
 * - `/layout/<ref>/`
 * - `/compare/<a>/<b>/`
 *
 * `<ref>` is a bundled layout's id, or `community:<id>` for a community layout, and nothing else.
 * An id is a document id (letters, digits, `_`, `-`); the colon only ever follows `community`, which no
 * bundled id equals, so two layouts never share a segment. Nothing is percent-encoded: a segment
 * with a `%` is refused, so no layout has a second spelling, and `.`, `..` and empty segments, the
 * ways up and out of a path, are refused with it.
 */

export type PublicRef = { kind: 'bundled'; id: string } | { kind: 'community'; id: string };

export type PublicPath =
  | { route: 'layout'; ref: PublicRef }
  | { route: 'compare'; a: PublicRef; b: PublicRef };

const COMMUNITY_PREFIX = 'community:';
const MAX_ID_LENGTH = 64;

/**
 * Exactly the ids a document may have (`isDocumentId`), so every layout the Library can hold has an
 * address: letters, digits, `_` and `-`, all URL-safe. Paths are case-sensitive, so `A` and `a` are
 * two layouts and each still has one spelling.
 */
function validId(id: string): boolean {
  return id.length <= MAX_ID_LENGTH && isDocumentId(id);
}

/** The path segment that names a layout, or null when its id has no public form. */
export function publicSegment(ref: PublicRef): string | null {
  if (!validId(ref.id)) return null;
  return ref.kind === 'community' ? `${COMMUNITY_PREFIX}${ref.id}` : ref.id;
}

/** The layout a path segment names, or null for anything `publicSegment` would not write. */
export function parsePublicSegment(segment: string): PublicRef | null {
  if (segment.startsWith(COMMUNITY_PREFIX)) {
    const id = segment.slice(COMMUNITY_PREFIX.length);
    return validId(id) ? { kind: 'community', id } : null;
  }
  return validId(segment) ? { kind: 'bundled', id: segment } : null;
}

export function publicLayoutPath(ref: PublicRef): string | null {
  const segment = publicSegment(ref);
  return segment === null ? null : `/layout/${segment}/`;
}

/** Order matters: A then B, and a layout may be compared with itself. */
export function publicComparePath(a: PublicRef, b: PublicRef): string | null {
  const first = publicSegment(a);
  const second = publicSegment(b);
  return first === null || second === null ? null : `/compare/${first}/${second}/`;
}

/**
 * What an address names, with or without its trailing slash, or null when it is not exactly one of
 * the public shapes. `pathname` is the path alone, from the site's root: no query, no fragment.
 */
export function parsePublicPath(pathname: string): PublicPath | null {
  if (!pathname.startsWith('/')) return null;
  const trimmed = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const parts = trimmed.slice(1).split('/');
  if (parts[0] === 'layout' && parts.length === 2) {
    const ref = parsePublicSegment(parts[1]);
    return ref ? { route: 'layout', ref } : null;
  }
  if (parts[0] === 'compare' && parts.length === 3) {
    const a = parsePublicSegment(parts[1]);
    const b = parsePublicSegment(parts[2]);
    return a && b ? { route: 'compare', a, b } : null;
  }
  return null;
}

/**
 * The pages the static catalog has published, each as the path the site serves: a public path is
 * only shared once its page is listed here, and until then the caller shares a portable link.
 */
export interface PublishedCatalog {
  /** Segments, as `publicSegment` writes them. */
  layouts: readonly string[];
  /** `<a>/<b>` pairs of segments, one for each order that has a page. */
  compares: readonly string[];
}

export function publishedLayoutPath(
  catalog: PublishedCatalog | null | undefined,
  ref: PublicRef,
): string | null {
  const segment = publicSegment(ref);
  if (!catalog || segment === null || !catalog.layouts.includes(segment)) return null;
  return publicLayoutPath(ref);
}

export function publishedComparePath(
  catalog: PublishedCatalog | null | undefined,
  a: PublicRef,
  b: PublicRef,
): string | null {
  const first = publicSegment(a);
  const second = publicSegment(b);
  if (!catalog || first === null || second === null) return null;
  return catalog.compares.includes(`${first}/${second}`) ? publicComparePath(a, b) : null;
}
