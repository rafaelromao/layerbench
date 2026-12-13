import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnalyticsClient } from './client.js';

afterEach(() => vi.useRealTimers());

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
});
