import { toFragment } from './fragment.js';
import type { RawSearch } from './params.js';

// A static host refuses a request whose address (the `#` is never sent) is about 8 KB or longer.
const MAX_REQUEST_CHARS = 7_900;
// Chromium limits the complete serialized URL, including its fragment, to 2 Mi characters.
const MAX_URL_CHARS = 2_097_152;

/**
 * Whether the address the router would write for `search` on `route` is one a browser or the static
 * host would refuse. Layouts never saved leave the query for the fragment as they do in the address
 * bar (`toFragment`), so only the rest counts against the request, and all of it against the browser.
 */
export function addressTooLong(
  route: 'analyze' | 'compare' | 'library',
  search: RawSearch,
  origin: string,
): boolean {
  const base = new URL(import.meta.env.BASE_URL, 'https://base.invalid').pathname;
  const url = new URL(`${base.endsWith('/') ? base : `${base}/`}${route}`, origin);
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value);
  }
  toFragment(url);
  // GitHub Pages can append a slash when serving the route's directory index.
  const slash = url.pathname.endsWith('/') ? 0 : 1;
  return (
    url.href.length + slash >= MAX_URL_CHARS ||
    url.pathname.length + url.search.length + slash >= MAX_REQUEST_CHARS
  );
}
