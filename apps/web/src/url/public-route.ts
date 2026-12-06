import { isDocumentId } from '@layerbench/core';

/** Encode a public reference as one canonical URL path segment. */
export function publicSegment(id: string): string {
  const raw = id.startsWith('community:') ? id.slice('community:'.length) : id;
  if (!isDocumentId(raw)) throw new Error('Invalid public layout ID');
  return encodeURIComponent(id);
}

/** Accept only canonical encodings of bundled or community IDs. */
export function readPublicSegment(segment: string): string | null {
  try {
    const id = decodeURIComponent(segment);
    return publicSegment(id) === segment ? id : null;
  } catch {
    return null;
  }
}

/** Escape percent signs and dashes so the pair separator cannot occur inside a filename. */
export function comparisonImageKey(a: string, b: string): string {
  return [a, b]
    .sort()
    .map((id) => publicSegment(id).replaceAll('%', '~').replaceAll('-', '~2D'))
    .join('--');
}

export type PublicPath = { kind: 'layout'; id: string } | { kind: 'compare'; a: string; b: string };

/** The static page of a layout, with the trailing slash GitHub Pages canonicalizes to. */
export function layoutPath(id: string): string {
  return `/layout/${publicSegment(id)}/`;
}

/** The static page of an ordered comparison: A then B, as the reader asked. */
export function comparePath(a: string, b: string): string {
  return `/compare/${publicSegment(a)}/${publicSegment(b)}/`;
}

/**
 * Read exactly the public path shapes, with or without the trailing slash. Anything else, any
 * extra segment, empty segment, or non-canonical encoding is not a public path.
 */
export function parsePublicPath(pathname: string): PublicPath | null {
  const parts = pathname.replace(/\/$/, '').split('/');
  if (parts[0] !== '') return null;
  if (parts[1] === 'layout' && parts.length === 3) {
    const id = readPublicSegment(parts[2] ?? '');
    return id === null ? null : { kind: 'layout', id };
  }
  if (parts[1] === 'compare' && parts.length === 4) {
    const a = readPublicSegment(parts[2] ?? '');
    const b = readPublicSegment(parts[3] ?? '');
    return a === null || b === null ? null : { kind: 'compare', a, b };
  }
  return null;
}

/** The interactive view a public path opens, with default settings and no snapshot state. */
export function publicEntrySearch(path: PublicPath): { pathname: string; search: string } {
  if (path.kind === 'layout') {
    return { pathname: '/analyze', search: `?${new URLSearchParams({ layout: path.id })}` };
  }
  return {
    pathname: '/compare',
    search: `?${new URLSearchParams({ layout: path.a, b: path.b })}`,
  };
}
