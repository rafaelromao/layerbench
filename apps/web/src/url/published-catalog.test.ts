import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureShareOffer } from './share-offer.js';

const FIVE_MINUTES = 5 * 60_000;
const ORIGIN = 'https://layerbench.github.io';
const first = { layouts: ['qwerty', 'dvorak'], compares: ['qwerty/dvorak'] };
const refreshed = { layouts: ['qwerty', 'colemak'], compares: ['qwerty/colemak'] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function loadCatalog() {
  vi.resetModules();
  return import('./published-catalog.js');
}

describe('publishedCatalog', () => {
  it('fetches the generated manifest, caches success, then refreshes after five minutes', async () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(first))
      .mockResolvedValueOnce(json(refreshed));
    vi.stubGlobal('fetch', fetcher);
    const { publishedCatalog } = await loadCatalog();

    await expect(publishedCatalog()).resolves.toEqual(first);
    await expect(publishedCatalog()).resolves.toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe('/preview/manifest.json');
    expect(options).toEqual({ cache: 'no-cache' });

    now += FIVE_MINUTES;
    await expect(publishedCatalog()).resolves.toEqual(refreshed);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent manifest requests', async () => {
    let resolveResponse!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
    const fetcher = vi.fn(() => response);
    vi.stubGlobal('fetch', fetcher);
    const { publishedCatalog } = await loadCatalog();

    const a = publishedCatalog();
    const b = publishedCatalog();
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveResponse(json(first));

    await expect(Promise.all([a, b])).resolves.toEqual([first, first]);
  });

  it('fetches the manifest beneath a non-root Vite base path', async () => {
    vi.stubEnv('BASE_URL', '/fork/');
    const fetcher = vi.fn().mockResolvedValue(json(first));
    vi.stubGlobal('fetch', fetcher);
    const { publishedCatalog } = await loadCatalog();

    await expect(publishedCatalog()).resolves.toEqual(first);
    expect(new URL(String(fetcher.mock.calls[0]?.[0])).pathname).toBe(
      '/fork/preview/manifest.json',
    );
  });

  it('returns no catalog for absent, malformed, or invalid responses', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({}, 404))
      .mockResolvedValueOnce(new Response('{malformed'))
      .mockResolvedValueOnce(json({ layouts: ['qwerty', 7], compares: [] }));
    vi.stubGlobal('fetch', fetcher);
    const { publishedCatalog } = await loadCatalog();

    await expect(publishedCatalog()).resolves.toBeNull();
    await expect(publishedCatalog()).resolves.toBeNull();
    await expect(publishedCatalog()).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('drops expired readiness after refresh failure and gives Share a portable link', async () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const fetcher = vi.fn().mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json({}, 503));
    vi.stubGlobal('fetch', fetcher);
    const { publishedCatalog } = await loadCatalog();

    await expect(publishedCatalog()).resolves.toEqual(first);
    now += FIVE_MINUTES;
    const catalog = await publishedCatalog();
    expect(catalog).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);

    const offer = await captureShareOffer(
      { route: 'analyze', a: { ref: 'qwerty', layer: 0 } },
      catalog,
      ORIGIN,
      '/',
    );
    expect(offer.decision).toEqual({ kind: 'long', reason: 'unpublished' });
    expect(offer.link).toBe(`${ORIGIN}/analyze?layout=qwerty&share=1`);
  });
});
