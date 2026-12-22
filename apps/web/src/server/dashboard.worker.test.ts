import { describe, expect, it } from 'vitest';
import {
  type DashboardDatabase,
  DashboardInputError,
  exportPayload,
  exportWeb,
  handleDashboard,
  loadData,
  parseOptions,
  queries,
} from '../../../../worker/analytics/dashboard.js';
import { renderDashboardPage } from '../../../../worker/analytics/dashboard-page.js';

const now = Date.parse('2026-12-16T12:00:00Z');
const token = 't'.repeat(32);
const origin = 'https://layerbench-analytics-dashboard.rafaelromao.workers.dev';

interface Fixture {
  days?: { day: string; refreshed_at: string }[];
  throttled?: { day: string; site: string; estimated_events: number }[];
  daily?: { day: string; site: string; estimated_events: number }[];
  events?: { site: string; event: string; estimated_events: number }[];
  details?: {
    day: string;
    site: string;
    event: string;
    dimensions: string;
    estimated_events: number;
  }[];
  budget?: { day: string; site: string; batches: number }[];
  webDays?: { day: string; site: string }[];
  webDaily?: { day: string; site: string; page_views: number; visits: number }[];
  webRows?: {
    day: string;
    site: string;
    kind: string;
    key: string;
    page_views: number;
    visits: number;
  }[];
  /** The page-view tables are not there until the migration is applied. */
  noWeb?: boolean;
}

function fixtureDatabase(fixture: Fixture = {}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  let fail = false;
  const db: DashboardDatabase = {
    prepare(sql: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async all() {
          calls.push({ sql, params });
          if (fail) throw new Error('private database detail');
          if (sql.includes('web_traffic')) {
            if (fixture.noWeb) throw new Error('no such table: web_traffic');
            if (sql.includes('FROM web_traffic_days')) return { results: fixture.webDays ?? [] };
            if (sql.includes("kind = 'total'")) return { results: fixture.webDaily ?? [] };
            if (sql.includes("kind <> 'total'")) return { results: fixture.webRows ?? [] };
          }
          if (sql.includes('FROM aggregated_days')) return { results: fixture.days ?? [] };
          if (sql.includes('event = ?')) return { results: fixture.throttled ?? [] };
          if (sql.includes('GROUP BY day, site'))
            return {
              results:
                fixture.daily ??
                fixture.days?.map((day) => ({ ...day, site: 'app', estimated_events: 1 })) ??
                [],
            };
          if (sql.includes('GROUP BY site, event')) return { results: fixture.events ?? [] };
          if (sql.includes('LIMIT 2501')) return { results: fixture.details ?? [] };
          if (sql.includes('FROM ingestion_budget')) return { results: fixture.budget ?? [] };
          throw new Error('Unexpected query');
        },
      };
      return statement;
    },
  };
  return { db, calls, fail: () => (fail = true) };
}

function basic(password: string): string {
  return `Basic ${Buffer.from(`operator:${password}`).toString('base64')}`;
}

function auth(password = token): HeadersInit {
  return { Authorization: basic(password) };
}

const healthy: Fixture = {
  days: [{ day: '2026-12-15', refreshed_at: '2026-12-16T03:17:00Z' }],
  throttled: [],
  daily: [{ day: '2026-12-15', site: 'app', estimated_events: 4 }],
  events: [
    { site: 'app', event: 'app_opened', estimated_events: 3 },
    { site: 'app', event: 'feature_opened', estimated_events: 1 },
  ],
  details: [
    {
      day: '2026-12-15',
      site: 'app',
      event: 'app_opened',
      dimensions: '{"route":"guide"}',
      estimated_events: 3,
    },
  ],
  budget: [{ day: '2026-12-15', site: 'app', batches: 2 }],
};

describe('dashboard options', () => {
  it('defaults to the last 30 complete UTC days and accepts quick or custom ranges', () => {
    const base = new URL(`${origin}/`);
    const defaults = parseOptions(base, now);
    expect(defaults).toMatchObject({
      from: '2026-11-16',
      to: '2026-12-15',
      site: 'both',
      preset: '30d',
      today: '2026-12-16',
    });
    const week = parseOptions(new URL(`${origin}/?last=7d&site=app`), now);
    expect(week).toMatchObject({ from: '2026-12-09', to: '2026-12-15', site: 'app', preset: '7d' });
    const custom = parseOptions(
      new URL(`${origin}/?from=2026-12-01&to=2026-12-03&site=landing`),
      now,
    );
    expect(custom).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-03',
      site: 'landing',
      preset: 'custom',
    });
  });

  it('rejects malformed, repeated, mixed and out-of-range options', () => {
    for (const search of [
      '?last=0d',
      '?last=367d',
      '?last=7d&from=2026-12-01&to=2026-12-02',
      '?from=2026-12-01',
      '?from=2026-12-01&to=2026-12-17',
      '?from=2026-12-03&to=2026-12-01',
      '?from=2025-12-14&to=2026-12-15',
      '?from=2026-02-30&to=2026-03-01',
      '?site=other',
      '?site=app&site=landing',
      '?event=app_opened',
    ]) {
      expect(() => parseOptions(new URL(`${origin}/${search}`), now), search).toThrow(
        DashboardInputError,
      );
    }
  });
});

describe('dashboard queries', () => {
  it('parameterizes dates, site and exclusions and bounds detail and budget rows', () => {
    const options = parseOptions(new URL(`${origin}/?from=2026-12-01&to=2026-12-10&site=app`), now);
    const q = queries(options);
    expect(q.details.sql).toContain('LIMIT 2501');
    expect(q.details.params).toEqual(['2026-12-01', '2026-12-10', 'ingestion_throttled', 'app']);
    expect(q.events.params).toEqual(['2026-12-01', '2026-12-10', 'ingestion_throttled', 'app']);
    expect(q.budget.params).toEqual(['2026-12-04', '2026-12-10', 'app']);
    expect(q.details.sql).not.toContain('2026-12-01');
    expect(q.details.sql).not.toContain('app');
  });

  it('marks missing, throttled and truncated data as partial without losing totals', async () => {
    const options = parseOptions(new URL(`${origin}/?from=2026-12-14&to=2026-12-16`), now);
    const details = Array.from({ length: 2501 }, (_, index) => ({
      day: '2026-12-14',
      site: 'app',
      event: 'layout_opened',
      dimensions: JSON.stringify({ publicId: `id-${index}` }),
      estimated_events: 1,
    }));
    const { db } = fixtureDatabase({
      days: [{ day: '2026-12-14', refreshed_at: '2026-12-15T03:17:00Z' }],
      throttled: [{ day: '2026-12-14', site: 'app', estimated_events: 1 }],
      daily: [{ day: '2026-12-14', site: 'app', estimated_events: 2501 }],
      events: [{ site: 'app', event: 'layout_opened', estimated_events: 2501 }],
      details,
    });
    const data = await loadData(db, options);
    expect(data.meta.detailsTruncated).toBe(true);
    expect(data.details).toHaveLength(2500);
    expect(data.meta.missing).toEqual(['2026-12-15', '2026-12-16']);
    expect(data.meta.partial).toBe(true);
    expect(data.events[0].estimated_events).toBe(2501);
  });

  it('rejects malformed database rows and falls back to generic errors', async () => {
    const options = parseOptions(new URL(`${origin}/`), now);
    const broken: DashboardDatabase = {
      prepare() {
        return {
          bind() {
            return this;
          },
          async all() {
            return { results: [{ day: 1 }] };
          },
        };
      },
    };
    await expect(loadData(broken, options)).rejects.toThrow('Invalid D1 text');
  });
});

describe('dashboard worker', () => {
  const env = (fixture: Fixture = healthy) => {
    const database = fixtureDatabase(fixture);
    return {
      database,
      env: {
        DASHBOARD_ENABLED: 'true',
        DASHBOARD_TOKEN: token,
        AGGREGATES: database.db,
      },
    };
  };

  it('fails closed when disabled or missing a strong token', async () => {
    const { env: live } = env();
    expect(
      (await handleDashboard(new Request(`${origin}/`), { ...live, DASHBOARD_ENABLED: 'false' }))
        .status,
    ).toBe(404);
    expect(
      (await handleDashboard(new Request(`${origin}/`), { ...live, DASHBOARD_TOKEN: '' })).status,
    ).toBe(503);
    expect(
      (await handleDashboard(new Request(`${origin}/`), { ...live, DASHBOARD_TOKEN: 'short' }))
        .status,
    ).toBe(503);
  });

  it('requires Basic or Bearer token authentication before querying D1', async () => {
    const { env: live, database } = env();
    const missing = await handleDashboard(new Request(`${origin}/`), live);
    expect(missing.status).toBe(401);
    expect(missing.headers.get('WWW-Authenticate')).toBe(
      'Basic realm="LayerBench Analytics", charset="UTF-8"',
    );
    const wrong = await handleDashboard(
      new Request(`${origin}/`, { headers: auth('wrong') }),
      live,
    );
    expect(wrong.status).toBe(401);
    expect(database.calls).toHaveLength(0);
    const bearer = await handleDashboard(
      new Request(`${origin}/`, { headers: { Authorization: `Bearer ${token}` } }),
      live,
    );
    expect(bearer.status).toBe(200);
  });

  it('serves a nonce-constrained, no-store HTML dashboard with escaped embedded data', async () => {
    const hostile = '=cmd|</script><img src=x onerror=alert(1)>';
    const { env: live } = env({
      ...healthy,
      details: [
        {
          day: '2026-12-15',
          site: 'app',
          event: 'layout_opened',
          dimensions: JSON.stringify({ publicId: hostile }),
          estimated_events: 1,
        },
      ],
    });
    const response = await handleDashboard(
      new Request(`${origin}/?from=2026-12-15&to=2026-12-15`, { headers: auth() }),
      live,
      now,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const csp = response.headers.get('Content-Security-Policy') ?? '';
    const nonce = /style-src 'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    const body = await response.text();
    // The Worker sends the page as rendered, its nonce the one the policy names.
    const data = await loadData(
      live.AGGREGATES,
      parseOptions(new URL(`${origin}/?from=2026-12-15&to=2026-12-15`), now),
    );
    expect(body).toBe(renderDashboardPage(data, nonce ?? ''));
    expect(body).toContain(`<style nonce="${nonce}">`);
    expect(body).toContain(`<script nonce="${nonce}">`);
    expect(body).not.toMatch(/\sstyle="/);
    expect(body).toContain('Private operator dashboard');
    expect(body).toContain('not visitors');
    expect(body).not.toContain('</script><img');
    expect(body).toContain('\\u003c/script\\u003e\\u003cimg');
    expect(body).not.toContain('<img');
    expect(body).not.toContain('<script>alert');
  });

  it('rejects unsupported methods, routes, input and database failures generically', async () => {
    const { env: live, database } = env();
    expect(
      (await handleDashboard(new Request(`${origin}/`, { method: 'POST', headers: auth() }), live))
        .status,
    ).toBe(405);
    expect(
      (await handleDashboard(new Request(`${origin}/x`, { headers: auth() }), live)).status,
    ).toBe(404);
    expect(
      (await handleDashboard(new Request(`${origin}/?from=nope&to=x`, { headers: auth() }), live))
        .status,
    ).toBe(400);
    database.fail();
    const failed = await handleDashboard(new Request(`${origin}/`, { headers: auth() }), live);
    expect(failed.status).toBe(500);
    expect(await failed.text()).toBe('Dashboard unavailable');
  });

  it('exports CSV and JSON behind the same authentication', async () => {
    const { env: live } = env({
      ...healthy,
      details: [
        {
          day: '2026-12-15',
          site: 'app',
          event: 'app_opened',
          dimensions: '=cmd|calc',
          estimated_events: 3,
        },
      ],
      days: [],
    });
    const url = `${origin}/export?format=csv&from=2026-12-15&to=2026-12-15&site=app`;
    expect((await handleDashboard(new Request(url), live)).status).toBe(401);
    const csv = await handleDashboard(new Request(url, { headers: auth() }), live, now);
    expect(csv.status).toBe(200);
    expect(csv.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(csv.headers.get('Content-Disposition')).toContain('layerbench-analytics-2026-12-15');
    expect(csv.headers.get('Cache-Control')).toBe('no-store');
    const text = await csv.text();
    expect(text).toContain('period,site,event,detail,estimated_events,tier');
    expect(text).toContain("'=cmd|calc");
    expect(text).toContain('true');
    const json = await handleDashboard(
      new Request(url.replace('format=csv', 'format=json'), { headers: auth() }),
      live,
      now,
    );
    const parsed = JSON.parse(await json.text());
    expect(parsed.data[0]).toMatchObject({
      period: '2026-12-15',
      event: 'app_opened',
      tier: 'essential',
    });
    expect(parsed.metadata.details_truncated).toBe(false);
    expect(parsed.metadata.partial).toBe(true);
  });

  it('keeps exports bounded and surfaces truncation in metadata', async () => {
    const options = parseOptions(new URL(`${origin}/?from=2026-12-15&to=2026-12-15`), now);
    const details = Array.from({ length: 2501 }, (_, index) => ({
      day: '2026-12-15',
      site: 'app' as const,
      event: 'app_opened',
      dimensions: `{"route":"guide","n":${index}}`,
      estimated_events: 1,
    }));
    const { db } = fixtureDatabase({ details, days: [] });
    const data = await loadData(db, options);
    const json = JSON.parse(exportPayload(data, 'json'));
    expect(json.metadata.details_truncated).toBe(true);
    expect(json.data).toHaveLength(2500);
    expect(json.metadata.note).toContain('limited to 2500');
  });

  it('supports HEAD without a body', async () => {
    const { env: live } = env();
    const response = await handleDashboard(
      new Request(`${origin}/`, { method: 'HEAD', headers: auth() }),
      live,
      now,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });

  describe('web traffic', () => {
    const web: Fixture = {
      ...healthy,
      webDays: [
        { day: '2026-12-15', site: 'app' },
        { day: '2026-12-15', site: 'landing' },
      ],
      webDaily: [
        { day: '2026-12-15', site: 'app', page_views: 12, visits: 7 },
        { day: '2026-12-15', site: 'landing', page_views: 5, visits: 5 },
      ],
      webRows: [
        { day: '2026-12-15', site: 'app', kind: 'country', key: 'BR', page_views: 9, visits: 5 },
        { day: '2026-12-15', site: 'app', kind: 'path', key: '+cmd', page_views: 3, visits: 2 },
      ],
    };

    it('reads reconciled days, totals and breakdowns with the same bound parameters', async () => {
      const options = parseOptions(
        new URL(`${origin}/?from=2026-12-14&to=2026-12-15&site=app`),
        now,
      );
      const q = queries(options);
      for (const query of [q.webDays, q.webDaily, q.webBreakdowns]) {
        expect(query.sql).toContain('site = ?');
        expect(query.params).toEqual(['2026-12-14', '2026-12-15', 'app']);
        expect(query.sql).not.toContain('app');
      }
      expect(q.webBreakdowns.sql).toContain('LIMIT 6001');
      const { db } = fixtureDatabase(web);
      const data = await loadData(db, options);
      expect(data.web).toMatchObject({ available: true, truncated: false });
      expect(data.web.days).toHaveLength(2);
      expect(data.web.daily[0]).toEqual({
        day: '2026-12-15',
        site: 'app',
        page_views: 12,
        visits: 7,
      });
      expect(data.web.breakdowns.map((row) => row.kind)).toEqual(['country', 'path']);
    });

    it('keeps everything else working until the page-view migration is applied', async () => {
      const options = parseOptions(new URL(`${origin}/?from=2026-12-15&to=2026-12-15`), now);
      const { db } = fixtureDatabase({ ...healthy, noWeb: true });
      const data = await loadData(db, options);
      expect(data.web).toEqual({
        available: false,
        days: [],
        daily: [],
        breakdowns: [],
        truncated: false,
      });
      expect(data.events).toHaveLength(2);
    });

    it('flags truncated breakdowns and refuses malformed rows', async () => {
      const options = parseOptions(new URL(`${origin}/?from=2026-12-15&to=2026-12-15`), now);
      const many = Array.from({ length: 6001 }, (_, i) => ({
        day: '2026-12-15',
        site: 'app',
        kind: 'path',
        key: `/p${i}`,
        page_views: 1,
        visits: 1,
      }));
      const data = await loadData(fixtureDatabase({ ...web, webRows: many }).db, options);
      expect(data.web.truncated).toBe(true);
      expect(data.web.breakdowns).toHaveLength(6000);
      await expect(
        loadData(
          fixtureDatabase({
            ...web,
            webRows: [{ ...many[0], kind: 'bogus' }],
          }).db,
          options,
        ),
      ).rejects.toThrow('Invalid D1 web kind');
    });

    it('exports page views behind the same authentication, with spreadsheet formulas defused', async () => {
      const { env: live } = env(web);
      const url = `${origin}/export?dataset=web&format=csv&from=2026-12-15&to=2026-12-15`;
      expect((await handleDashboard(new Request(url), live)).status).toBe(401);
      const csv = await handleDashboard(new Request(url, { headers: auth() }), live, now);
      expect(csv.status).toBe(200);
      expect(csv.headers.get('Content-Disposition')).toContain('layerbench-web-traffic-2026-12-15');
      const text = await csv.text();
      expect(text.split('\n')[0]).toBe('period,site,kind,key,page_views,visits,from,to,truncated');
      expect(text).toContain('"2026-12-15","app","total","","12","7"');
      expect(text).toContain('"\'+cmd"');
      const json = JSON.parse(
        await (
          await handleDashboard(
            new Request(url.replace('format=csv', 'format=json'), { headers: auth() }),
            live,
            now,
          )
        ).text(),
      );
      expect(json.metadata).toMatchObject({ available: true, reconciled_days: 1 });
      expect(json.data).toHaveLength(4);
      expect(
        (await handleDashboard(new Request(`${url}x`, { headers: auth() }), live, now)).status,
      ).toBe(400);
      expect(
        (
          await handleDashboard(
            new Request(`${origin}/export?dataset=other`, { headers: auth() }),
            live,
            now,
          )
        ).status,
      ).toBe(400);
    });

    it('exports an empty but explicit answer when nothing is reconciled', async () => {
      const options = parseOptions(new URL(`${origin}/?from=2026-12-15&to=2026-12-15`), now);
      const data = await loadData(fixtureDatabase({ ...healthy, noWeb: true }).db, options);
      expect(JSON.parse(exportWeb(data, 'json'))).toMatchObject({
        metadata: { available: false, reconciled_days: 0 },
        data: [],
      });
      expect(exportWeb(data, 'csv').split('\n')).toHaveLength(1);
    });
  });
});
