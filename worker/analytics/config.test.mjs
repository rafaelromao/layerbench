import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configs } from './config.mjs';
import { publishLanding } from './landing.mjs';
import { usage } from './monitor.mjs';

test('usage distinguishes missing groups from zero and flags pressure', async () => {
  const group = (date, sum) => ({ dimensions: { date }, sum });
  const account = {
    workersInvocationsAdaptive: [
      group('2026-12-11', { requests: 50000, errors: 0 }),
      group('2026-12-12', { requests: 12, errors: 0 }),
    ],
    d1AnalyticsAdaptiveGroups: [group('2026-12-12', { rowsRead: 0, rowsWritten: 0 })],
  };
  const rows = await usage(
    { CF_ACCOUNT_ID: 'a'.repeat(32), CF_ANALYTICS_TOKEN: 'fixture' },
    async () => Response.json({ data: { viewer: { accounts: [account] } } }),
    Date.parse('2026-12-13'),
  );
  assert.deepEqual(
    rows.slice(-3).map((r) => r.status),
    ['review', 'ok', 'unknown'],
  );
});

const id = '00000000-0000-0000-0000-000000000000';
test("the landing page gets Cloudflare's beacon only with a valid site token", () => {
  const html =
    "<html data-analytics-enabled=\"false\">default-src 'none'; script-src 'self'; </html>";
  const env = {
    LANDING_ANALYTICS_ENABLED: 'true',
    VITE_ANALYTICS_ORIGIN: 'https://layerbench-analytics.rafaelromao.workers.dev',
  };
  assert.doesNotMatch(publishLanding(html, env), /cloudflareinsights|web-analytics/);
  const page = publishLanding(html, { ...env, LANDING_WEB_ANALYTICS_TOKEN: 'b'.repeat(32) });
  assert.match(page, /data-web-analytics-token="b{32}"/);
  assert.match(
    page,
    /script-src 'self' https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js;/,
  );
  assert.match(
    page,
    /connect-src \S+\/api\/analytics https:\/\/cloudflareinsights\.com\/cdn-cgi\/rum;/,
  );
  assert.throws(() => publishLanding(html, { ...env, LANDING_WEB_ANALYTICS_TOKEN: '"><x' }));
});
test('no shared deployment names, datasets or throttles; both defaults fail closed', () => {
  const prod = configs('production', id);
  const stage = configs('staging', id);
  for (const pair of [prod, stage]) {
    assert.equal(pair.ingest.vars.ANALYTICS_ENABLED, 'false');
    assert.equal(pair.aggregate.vars.AGGREGATION_ENABLED, 'false');
    assert.deepEqual(pair.aggregate.triggers.crons, []);
    assert.equal(pair.aggregate.workers_dev, false);
    assert.ok(pair.aggregate.compatibility_flags.includes('fetch_redirect_error'));
    assert.equal(pair.aggregate.vars.DATASET, pair.ingest.analytics_engine_datasets[0].dataset);
    assert.equal(
      pair.ingest.d1_databases[0].database_name,
      pair.aggregate.d1_databases[0].database_name,
    );
    assert.equal(
      pair.dashboard.d1_databases[0].database_name,
      pair.aggregate.d1_databases[0].database_name,
    );
    assert.equal(pair.dashboard.vars.DASHBOARD_ENABLED, 'false');
    assert.equal(pair.dashboard.workers_dev, true);
    assert.equal(pair.dashboard.preview_urls, false);
  }
  assert.notEqual(prod.aggregate.vars.DATASET, stage.aggregate.vars.DATASET);
  assert.notEqual(prod.ingest.name, stage.ingest.name);
  assert.notEqual(prod.aggregate.name, stage.aggregate.name);
  assert.notEqual(prod.dashboard.name, stage.dashboard.name);
  assert.equal(
    new Set([...prod.ingest.ratelimits, ...stage.ingest.ratelimits].map((r) => r.namespace_id))
      .size,
    6,
  );
});
test('the dashboard follows the daily aggregation state and holds no token in rendered configs', () => {
  const daily = configs('production', id, 'daily', '2026-01-01');
  assert.equal(daily.dashboard.vars.DASHBOARD_ENABLED, 'true');
  assert.equal(configs('production', id, 'collect').dashboard.vars.DASHBOARD_ENABLED, 'false');
  assert.equal(JSON.stringify(daily.dashboard).includes('DASHBOARD_TOKEN'), false);
});
test('the daily job fires on eight consecutive minutes, one for each day it can reconcile', () => {
  const crons = (stage) => configs(stage, id, 'daily', '2026-01-01').aggregate.triggers.crons;
  assert.deepEqual(crons('production'), ['17-24 3 * * *']);
  assert.deepEqual(crons('staging'), ['41-48 3 * * *']);
});
test('page views add eight minutes to the cron and need valid site tags', () => {
  const web = { firstDay: '2026-01-02', appTag: 'a'.repeat(32), landingTag: 'b'.repeat(32) };
  const pair = configs('production', id, 'daily', '2026-01-01', undefined, web);
  assert.deepEqual(pair.aggregate.triggers.crons, ['17-32 3 * * *']);
  assert.deepEqual(
    [
      pair.aggregate.vars.WEB_ANALYTICS_FIRST_DAY,
      pair.aggregate.vars.WEB_ANALYTICS_APP_TAG,
      pair.aggregate.vars.WEB_ANALYTICS_LANDING_TAG,
    ],
    ['2026-01-02', web.appTag, web.landingTag],
  );
  assert.deepEqual(
    configs('staging', id, 'daily', '2026-01-01', undefined, web).aggregate.triggers.crons,
    ['41-56 3 * * *'],
  );
  assert.equal(
    configs('production', id, 'daily', '2026-01-01').aggregate.vars.WEB_ANALYTICS_FIRST_DAY,
    undefined,
  );
  for (const bad of [
    { ...web, appTag: 'tag' },
    { ...web, firstDay: '2025-12-31' },
    { ...web, appTag: undefined, landingTag: undefined },
  ])
    assert.throws(() => configs('production', id, 'daily', '2026-01-01', undefined, bad));
  assert.throws(() => configs('production', id, 'collect', undefined, undefined, web));
});
test('can stop ingestion independently and reject malformed recovery commands', () => {
  const pair = configs('staging', id, 'drain', '2026-01-01');
  assert.equal(pair.ingest.vars.ANALYTICS_ENABLED, 'false');
  assert.equal(pair.aggregate.triggers.crons.length, 1);
  assert.throws(() => configs('production', id, 'daily'));
  assert.throws(() => configs('production', id, 'daily', '2026-02-30'));
  assert.throws(() => configs('production', id, 'daily', '2026-01-01', '2025-12-01'));
  assert.throws(() => configs('production', 'layerbench-shares'));
});
