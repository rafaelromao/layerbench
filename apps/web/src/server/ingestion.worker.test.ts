import { describe, expect, it, vi } from 'vitest';
import { type AnalyticsEnv, handleAnalytics } from '../../../../worker/analytics/index.js';

const endpoint = 'https://analytics.example.workers.dev/api/analytics';
const allowed = 'https://layerbench.github.io';

function environment() {
  const writeDataPoint = vi.fn();
  const limit = vi.fn().mockResolvedValue({ success: true });
  const env: AnalyticsEnv = {
    BUDGET: { prepare: () => ({ bind: () => ({ first: async () => ({ batches: 1 }) }) }) },
    ANALYTICS_ENABLED: 'true',
    EVENTS: { writeDataPoint },
    SOURCE_LIMIT: { limit },
    SITE_LIMIT: { limit },
    THROTTLE_NOTICE: { limit },
  };
  return { env, writeDataPoint, limit };
}

function request(body: unknown, origin = allowed, headers = {}) {
  return new Request(endpoint, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'text/plain',
      'CF-Connecting-IP': '192.0.2.1',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const valid = { version: 1, events: [{ name: 'rules_customized', dimensions: {} }] };

describe('analytics ingestion', () => {
  it('requires a global reservation and emits a single exhaustion signal at the cap', async () => {
    const { env, writeDataPoint } = environment();
    expect((await handleAnalytics(request(valid), { ...env, BUDGET: undefined })).status).toBe(503);
    const first = vi.fn().mockResolvedValueOnce({ batches: 1000 }).mockResolvedValue(null);
    env.BUDGET = { prepare: () => ({ bind: () => ({ first }) }) };
    for (let i = 0; i < 2; i++)
      expect((await handleAnalytics(request(valid), env)).status).toBe(429);
    expect(writeDataPoint.mock.calls).toEqual([
      [{ indexes: ['app:ingestion_throttled'], blobs: ['app', 'ingestion_throttled', '{}'] }],
    ]);
  });
  it('does not apply Global Privacy Control to the essential counts', async () => {
    const { env, writeDataPoint } = environment();
    const essential = {
      version: 1,
      events: [{ name: 'app_opened', dimensions: { route: 'library' } }],
    };
    const mixed = {
      version: 1,
      events: [
        { name: 'app_opened', dimensions: { route: 'library' } },
        { name: 'rules_customized', dimensions: {} },
      ],
    };
    expect(
      (await handleAnalytics(request(essential, allowed, { 'Sec-GPC': '1' }), env)).status,
    ).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect((await handleAnalytics(request(valid, allowed, { 'Sec-GPC': '1' }), env)).status).toBe(
      403,
    );
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect((await handleAnalytics(request(mixed, allowed, { 'Sec-GPC': '1' }), env)).status).toBe(
      403,
    );
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
  });
  it('writes canonical events only and does not persist request metadata', async () => {
    const { env, writeDataPoint } = environment();
    expect((await handleAnalytics(request(valid), env)).status).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ['app:rules_customized'],
      blobs: ['app', 'rules_customized', '{}'],
    });
  });

  it('rejects untrusted origins, disabled ingestion and throttled requests', async () => {
    const { env, writeDataPoint, limit } = environment();
    expect((await handleAnalytics(request(valid, 'https://example.org'), env)).status).toBe(404);
    expect(
      (await handleAnalytics(request(valid), { ...env, ANALYTICS_ENABLED: 'false' })).status,
    ).toBe(503);
    limit.mockResolvedValue({ success: false });
    expect((await handleAnalytics(request(valid), env)).status).toBe(429);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it('accepts a simple POST and reports site throttling with bounded server-only markers', async () => {
    const { env, writeDataPoint } = environment();
    const notice = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValue({ success: false });
    env.SITE_LIMIT = { limit: vi.fn().mockResolvedValue({ success: false }) };
    env.THROTTLE_NOTICE = { limit: notice };
    expect((await handleAnalytics(request(valid), env)).status).toBe(429);
    expect((await handleAnalytics(request(valid), env)).status).toBe(429);
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ['app:ingestion_throttled'],
      blobs: ['app', 'ingestion_throttled', '{}'],
    });
    expect(
      (await handleAnalytics(request(valid, allowed, { 'Content-Type': 'application/json' }), env))
        .status,
    ).toBe(415);
  });

  it('rejects oversized bodies and batches with private or wrong-site dimensions', async () => {
    const { env, writeDataPoint } = environment();
    expect((await handleAnalytics(request({ private: 'a'.repeat(8192) }), env)).status).toBe(413);
    expect(
      (
        await handleAnalytics(
          request({
            version: 1,
            events: [
              {
                name: 'layout_opened',
                dimensions: { layoutType: 'custom', publicId: 'private' },
              },
            ],
          }),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (await handleAnalytics(request(valid, 'https://rafaelromao.github.io'), env)).status,
    ).toBe(400);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it('rejects forged server-only diagnostics', async () => {
    const { env, writeDataPoint } = environment();
    const forged = { version: 1, events: [{ name: 'ingestion_throttled', dimensions: {} }] };
    expect((await handleAnalytics(request(forged), env)).status).toBe(400);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });
});
