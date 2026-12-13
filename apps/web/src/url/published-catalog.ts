import type { PublishedCatalog } from '@layerbench/core';

const CATALOG_TTL_MS = 5 * 60_000;

let loaded: { catalog: PublishedCatalog; expiresAt: number } | null = null;
let pending: Promise<PublishedCatalog | null> | null = null;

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
  const now = Date.now();
  if (loaded && now < loaded.expiresAt) return loaded.catalog;
  if (loaded) loaded = null;
  if (pending) return pending;

  pending = (async () => {
    try {
      const response = await fetch(
        new URL('preview/manifest.json', new URL(import.meta.env.BASE_URL, location.origin)),
        { cache: 'no-cache' },
      );
      if (!response.ok) return null;
      const value: unknown = await response.json();
      if (!isCatalog(value)) return null;
      loaded = { catalog: value, expiresAt: Date.now() + CATALOG_TTL_MS };
      return value;
    } catch {
      return null;
    }
  })().finally(() => {
    pending = null;
  });
  return pending;
}
