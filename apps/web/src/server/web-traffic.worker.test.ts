import { describe, expect, it, vi } from 'vitest';
import worker from '../../../../worker/analytics/aggregation-worker.js';
import {
  aggregateWebTraffic,
  countryKey,
  deviceKey,
  OTHER,
  pathKey,
  reconcileTraffic,
  referrerKey,
  trafficDays,
  trafficVariables,
  validatedTraffic,
} from '../../../../worker/analytics/web-traffic.js';

const group = (count: number, dimensions?: Record<string, string | null>, visits = count) => ({
  count,
  sum: { visits },
  avg: { sampleInterval: 1 },
  ...(dimensions ? { dimensions } : {}),
});

function answer(overrides: Record<string, unknown[]> = {}) {
  return {
    data: {
      viewer: {
        accounts: [
          {
            total: [group(10, undefined, 6)],
            country: [group(7, { countryName: 'br' }), group(3, { countryName: 'US' })],
            path: [
              group(8, { requestPath: '/layout/romak' }),
              group(2, { requestPath: '/library' }),
            ],
            referrer: [group(6, { refererHost: '' }), group(4, { refererHost: 'GitHub.com' })],
            device: [group(9, { deviceType: 'desktop' }), group(1, { deviceType: 'mobile' })],
            ...overrides,
          },
        ],
      },
    },
    errors: null,
  };
}

function database() {
  const bind = vi.fn((...values: unknown[]) => ({ bind, values }));
  return {
    prepare: vi.fn((_sql: string) => ({ bind })),
    batch: vi.fn(async (_s: unknown[]) => []),
  };
}

const env = (extra = {}) => ({
  AGGREGATION_ENABLED: 'true',
  FIRST_COMPLETE_DAY: '2026-12-01',
  WEB_ANALYTICS_FIRST_DAY: '2026-12-02',
  WEB_ANALYTICS_APP_TAG: 'a'.repeat(32),
  WEB_ANALYTICS_LANDING_TAG: 'b'.repeat(32),
  AGGREGATES: database(),
  CF_ACCOUNT_ID: 'c'.repeat(32),
  CF_ANALYTICS_TOKEN: 'test-token',
  ...extra,
});

describe('web traffic aggregates', () => {
  it('keeps only counts under bounded, normalized keys', () => {
    const rows = validatedTraffic(answer());
    expect(rows[0]).toEqual({ kind: 'total', key: '', page_views: 10, visits: 6 });
    expect(rows.filter((r) => r.kind === 'country').map((r) => r.key)).toEqual(['BR', 'US']);
    // Layout and share identifiers never leave the provider: only the first path segment.
    expect(rows.filter((r) => r.kind === 'path').map((r) => r.key)).toEqual([
      '/layout',
      '/library',
    ]);
    expect(rows.filter((r) => r.kind === 'referrer').map((r) => r.key)).toEqual([
      'direct',
      'github.com',
    ]);
    expect(pathKey('/layout/abc123?code=secret#frag')).toBe('/layout');
    expect(pathKey('/Zm9vYmFy-1234')).toBe('/other');
    expect(pathKey('')).toBe('/');
    expect(countryKey(null)).toBe('XX');
    expect(referrerKey('exa mple.com')).toBe('other');
    expect(deviceKey('<script>')).toBe('unknown');
  });
  it('weights sampled counts and folds a long tail into one row, keeping the total whole', () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      group(200 - i, {
        requestPath: `/p${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`,
      }),
    );
    const rows = validatedTraffic(answer({ path: many }));
    const paths = rows.filter((r) => r.kind === 'path');
    expect(paths).toHaveLength(51);
    expect(paths.at(-1)?.key).toBe(OTHER);
    const sampled = validatedTraffic(
      answer({ total: [{ ...group(4, undefined, 2), avg: { sampleInterval: 10 } }] }),
    );
    expect(sampled[0]).toMatchObject({ page_views: 40, visits: 20 });
  });
  it('fails closed on errors, truncation, extra accounts and odd numbers', () => {
    expect(() => validatedTraffic({ ...answer(), errors: [{ message: 'denied' }] })).toThrow();
    expect(() => validatedTraffic({ data: { viewer: { accounts: [] } } })).toThrow();
    const account = (answer().data.viewer.accounts as unknown[])[0];
    expect(() =>
      validatedTraffic({ data: { viewer: { accounts: [account, account] } } }),
    ).toThrow();
    expect(() =>
      validatedTraffic(answer({ device: Array(20).fill(group(1, { deviceType: 'x' })) })),
    ).toThrow(/limit/);
    expect(() => validatedTraffic(answer({ total: [group(-1)] }))).toThrow();
    expect(() => validatedTraffic(answer({ total: [group(1.5)] }))).toThrow();
    expect(() => validatedTraffic(answer({ country: [group(1)] }))).toThrow();
    expect(() =>
      validatedTraffic(answer({ total: [{ ...group(1), avg: { sampleInterval: 0 } }] })),
    ).toThrow();
    expect(
      validatedTraffic(answer({ total: [], country: [], path: [], referrer: [], device: [] })),
    ).toEqual([{ kind: 'total', key: '', page_views: 0, visits: 0 }]);
  });
  it('queries one complete UTC day of one site and never a bad day or tag', () => {
    expect(trafficVariables('c'.repeat(32), 'a'.repeat(32), '2026-12-31')).toEqual({
      account: 'c'.repeat(32),
      tag: 'a'.repeat(32),
      start: '2026-12-31T00:00:00Z',
      end: '2027-01-01T00:00:00Z',
    });
    expect(() => trafficVariables('c'.repeat(32), 'a'.repeat(32), '2026-02-30')).toThrow();
    expect(() => trafficVariables('c'.repeat(32), '" } }', '2026-12-31')).toThrow();
    expect(
      trafficDays({ WEB_ANALYTICS_FIRST_DAY: '2026-12-08' }, Date.parse('2026-12-10T05:00Z')),
    ).toEqual(['2026-12-09', '2026-12-08']);
    expect(trafficDays({}, Date.parse('2026-12-10T05:00Z'))).toEqual([]);
  });
  it('replaces one site-day atomically and marks it reconciled', async () => {
    const db = database();
    await reconcileTraffic(
      db,
      '2026-12-09',
      'app',
      validatedTraffic(answer()),
      '2026-12-10T03:25:00Z',
    );
    const [statements] = db.batch.mock.calls[0] as unknown as [unknown[]];
    expect(statements).toHaveLength(3);
    const sql = db.prepare.mock.calls.map(([text]) => String(text));
    expect(sql[0]).toMatch(/^DELETE FROM web_traffic WHERE day = \? AND site = \?/);
    expect(sql[2]).toMatch(/web_traffic_days/);
    db.batch.mockRejectedValueOnce(new Error('provider detail with secrets'));
    await expect(reconcileTraffic(db, '2026-12-09', 'app', [], 'x')).rejects.toThrow(
      /^D1 reconciliation failed$/,
    );
  });
  it('runs each page-view day once a night, after the event runs, and reports failures safely', async () => {
    const queried: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        // The event runs ask the SQL API in plain text; only the page-view runs send GraphQL.
        if (!String(init.body).startsWith('{')) return Response.json({ rows: 0, data: [] });
        const { variables } = JSON.parse(String(init.body));
        queried.push(`${variables.tag[0]}${variables.start.slice(0, 10)}`);
        return Response.json(answer());
      }),
    );
    const config = env();
    try {
      // 16 consecutive minutes: eight event runs, then eight page-view runs.
      for (let minute = 17; minute <= 32; minute++)
        await worker.scheduled(
          { scheduledTime: Date.parse(`2026-12-09T03:${minute}:00Z`) },
          config,
        );
    } finally {
      vi.unstubAllGlobals();
    }
    expect(queried.sort()).toEqual([
      'a2026-12-02',
      'a2026-12-03',
      'a2026-12-04',
      'a2026-12-05',
      'a2026-12-06',
      'a2026-12-07',
      'a2026-12-08',
      'b2026-12-02',
      'b2026-12-03',
      'b2026-12-04',
      'b2026-12-05',
      'b2026-12-06',
      'b2026-12-07',
      'b2026-12-08',
    ]);
  });
  it('does nothing when off or unconfigured, and keeps provider text out of failures', async () => {
    const fetcher = vi.fn(async () => new Response('token=secret', { status: 403 }));
    vi.stubGlobal('fetch', fetcher);
    try {
      await aggregateWebTraffic(env({ AGGREGATION_ENABLED: 'false' }), Date.now(), 0);
      await aggregateWebTraffic(env({ WEB_ANALYTICS_FIRST_DAY: undefined }), Date.now(), 0);
      expect(fetcher).not.toHaveBeenCalled();
      const failure = aggregateWebTraffic(env(), Date.parse('2026-12-09T03:30:00Z'), 0);
      await expect(failure).rejects.toThrow(
        /^Web traffic failed for: app 2026-12-08 \(GraphQL request\)/,
      );
      await failure.catch((error: Error) => expect(error.message).not.toMatch(/secret|token/));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
