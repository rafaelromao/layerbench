import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnalyticsClient } from './client.js';

// Vitest's jsdom environment exposes its JSDOM instance, which can move the page to another URL.
const { jsdom } = globalThis as unknown as { jsdom: { reconfigure(o: { url: string }): void } };
const testUrl = window.location.href;
const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(document, 'referrer');
  localStorage.clear();
  jsdom.reconfigure({ url: testUrl });
});

describe('the production client', () => {
  it('delivers pending events when the page is hidden, and not before', async () => {
    jsdom.reconfigure({ url: 'https://layerbench.github.io/' });
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'true');
    vi.stubEnv('VITE_ANALYTICS_ORIGIN', 'https://layerbench-analytics.rafaelromao.workers.dev');
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    vi.resetModules();
    const { startAnalytics, track } = await import('./client.js');
    startAnalytics(new Set());
    track('app_opened', { route: 'library' });
    setVisibility('visible');
    expect(fetch).not.toHaveBeenCalled();
    setVisibility('hidden');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://layerbench-analytics.rafaelromao.workers.dev/api/analytics');
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    expect(JSON.parse(init.body).events).toEqual([
      { name: 'app_opened', dimensions: { route: 'library' } },
    ]);
    setVisibility('hidden');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['https://layerbench.github.io/library', 'layerbench'],
    ['https://rafaelromao.github.io/layerbench/', 'layerbench'],
    // By the host's name alone: neither the scheme nor the port matters.
    ['http://layerbench.github.io/', 'layerbench'],
    ['https://rafaelromao.github.io:8443/', 'layerbench'],
    ['https://github.com/rafaelromao/layerbench', 'github'],
    ['https://other.github.io/', 'external'],
    ['https://layerbench.github.io.example/', 'external'],
    ['', 'unknown'],
  ])('says a page opened from %o came from %s', async (referrer, source) => {
    jsdom.reconfigure({ url: 'https://layerbench.github.io/' });
    Object.defineProperty(document, 'referrer', { configurable: true, value: referrer });
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'true');
    vi.stubEnv('VITE_ANALYTICS_ORIGIN', 'https://layerbench-analytics.rafaelromao.workers.dev');
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    vi.resetModules();
    const { setAnalyticsChoice } = await import('./privacy.js');
    const { startAnalytics } = await import('./client.js');
    setAnalyticsChoice('all');
    startAnalytics(new Set());
    setVisibility('hidden');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body).events).toEqual([
      { name: 'page_loaded', dimensions: { source, duration: expect.any(String) } },
    ]);
  });

  it('sends nothing in a test build, hidden or not', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.resetModules();
    const { startAnalytics, track } = await import('./client.js');
    startAnalytics(new Set());
    track('app_opened', { route: 'library' });
    setVisibility('hidden');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('best-effort analytics client', () => {
  it('batches up to twenty and flushes a partial batch after thirty seconds', () => {
    vi.useFakeTimers();
    const deliver = vi.fn();
    const client = createAnalyticsClient({ allowed: () => true, publicIds: new Set(), deliver });
    for (let i = 0; i < 20; i++) client.track('rules_customized', {});
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(JSON.parse(deliver.mock.calls[0][0]).events).toHaveLength(20);
    client.track('rules_customized', {});
    vi.advanceTimersByTime(30_000);
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(JSON.parse(deliver.mock.calls[1][0]).events).toHaveLength(1);
  });

  it('discards pending events if permission is withdrawn before delivery', () => {
    vi.useFakeTimers();
    let allowed = true;
    const deliver = vi.fn();
    const client = createAnalyticsClient({ allowed: () => allowed, publicIds: new Set(), deliver });
    client.track('rules_customized', {});
    allowed = false;
    client.flush();
    client.track('rules_customized', {});
    vi.advanceTimersByTime(30_000);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('rejects unapproved public IDs and never retries a failed delivery', async () => {
    vi.useFakeTimers();
    const deliver = vi.fn().mockRejectedValue(new Error('network'));
    const client = createAnalyticsClient({ allowed: () => true, publicIds: new Set(), deliver });
    client.track('layout_opened', { layoutType: 'bundled', publicId: 'private' });
    client.flush();
    expect(deliver).not.toHaveBeenCalled();
    client.track('rules_customized', {});
    client.flush();
    await Promise.resolve();
    vi.advanceTimersByTime(60_000);
    expect(deliver).toHaveBeenCalledTimes(1);
  });
  it('queues only permitted tiers and discards withdrawn optional events immediately', () => {
    vi.useFakeTimers();
    let optional = false;
    const deliver = vi.fn();
    const client = createAnalyticsClient({
      allowed: (tier) => tier === 'essential' || optional,
      publicIds: new Set(),
      deliver,
    });
    client.track('rules_customized', {});
    client.track('app_opened', { route: 'library' });
    optional = true;
    client.track('rules_customized', {});
    optional = false;
    client.discardDisallowed();
    optional = true;
    client.flush();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(JSON.parse(deliver.mock.calls[0][0]).events).toEqual([
      { name: 'app_opened', dimensions: { route: 'library' } },
    ]);
  });
});
