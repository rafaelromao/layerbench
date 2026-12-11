import type { PublishedCatalog } from '@layerbench/core';

let loaded: PublishedCatalog | null = null;

function isCatalog(value: unknown): value is PublishedCatalog {
  const isList = (list: unknown): list is string[] =>
    Array.isArray(list) && list.every((item) => typeof item === 'string');
  return (
    typeof value === 'object' &&
    value !== null &&
    'layouts' in value &&
    'compares' in value &&
    isList(value.layouts) &&
    isList(value.compares)
  );
}

/**
 * The pages the static catalog has published, read from the site itself. A catalog that cannot be
 * read (not deployed yet, offline, malformed) says no page is ready: the caller then shares a
 * regular link, never a public address that might not exist.
 */
export async function publishedCatalog(): Promise<PublishedCatalog | null> {
  if (loaded) return loaded;
  try {
    const response = await fetch(
      new URL('preview/manifest.json', new URL(import.meta.env.BASE_URL, location.origin)),
    );
    if (!response.ok) return null;
    const value: unknown = await response.json();
    if (!isCatalog(value)) return null;
    loaded = value;
    return loaded;
  } catch {
    return null;
  }
}
