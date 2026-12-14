import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { options, queries, readD1, report, tierOf } from '../../../../worker/analytics/cli.js';
import { EVENT_TIERS, THROTTLE_MARKER } from './events.js';

// Node 22 exposes sqlite at runtime, but Vite's client resolver cannot bundle it.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
const now = Date.parse('2026-02-02T12:30Z');
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('../../worker/analytics/migrations/0001_daily_events.sql', 'utf8'));
  db.exec(`INSERT INTO aggregated_days VALUES ('2026-01-30','now'),('2026-01-31','now'),('2026-02-01','now');
    INSERT INTO daily_events VALUES
    ('2026-02-01','app','layout_opened','{"layoutType":"bundled","publicId":"qwerty"}',5),
    ('2026-01-31','app','layout_opened','{"layoutType":"bundled","publicId":"romak"}',3),
    ('2026-01-31','app','feature_opened','{"feature":"library"}',2),
    ('2026-01-31','landing','landing_cta_clicked','{"cta":"guide"}',7),
    ('2026-02-01','landing','ingestion_throttled','{}',1);
    PRAGMA query_only = ON;`);
  return async (command: string) => {
    try {
      return await report(options(command.split(' '), now), async ({ sql, params }) => {
        expect(sql).toMatch(/^SELECT /);
        return db.prepare(sql).all(...params) as Record<string, string | number>[];
      });
    } finally {
      db.close();
    }
  };
}
it('runs all examples on the real D1 schema without write permission', async () => {
  expect(await fixture()('overview --last 30d')).toContain('not visitors');
  const layouts = JSON.parse(await fixture()('layouts --last 90d --format json'));
  expect(layouts.data.map((r: { detail: string }) => r.detail)).toEqual(['qwerty', 'romak']);
  expect(await fixture()('features --last 30d --site app')).not.toContain('landing_cta_clicked');
  const growth = JSON.parse(await fixture()('growth --monthly --format json'));
  expect(growth.data.map((r: { period: string }) => r.period)).toEqual([
    '2026-01',
    '2026-01',
    '2026-01',
    '2026-02',
  ]);
  expect(growth.metadata.throttled).toEqual([{ site: 'landing', day: '2026-02-01' }]);
  const boundary = JSON.parse(
    await fixture()('growth --from 2026-01-30 --to 2026-01-31 --format json'),
  );
  expect(boundary.metadata.partial).toBe(true);
  const csv = await fixture()('export --last 365d');
  expect(csv).toContain('""publicId"":""qwerty""');
  expect(csv).not.toContain('ingestion_throttled');
});
it('distinguishes a reconciled empty day, pending today and a missing day', async () => {
  const result = JSON.parse(
    await fixture()('overview --from 2026-01-29 --to 2026-02-02 --format json'),
  );
  expect(result.metadata.missing).toEqual(['2026-01-29', '2026-02-02']);
  expect(result.metadata.partial).toBe(true);
  const empty = JSON.parse(
    await fixture()('overview --from 2026-01-30 --to 2026-01-30 --format json'),
  );
  expect(empty.data).toEqual([]);
  expect(empty.metadata.partial).toBe(false);
});
it.each([
  'overview --last 367d',
  'export --site private',
  'overview --to 2026-01-01',
  'layouts --from 2025-02-29 --to 2025-03-01',
  'visitors',
  'overview --format xml',
  'overview --last 0d',
])('refuses %s', (args) => {
  expect(() => options(args.split(' '), now)).toThrow();
});
it('does not expose provider errors or credentials', async () => {
  const request = vi.fn().mockRejectedValue(Error('secret'));
  const read = await readD1(
    {
      CF_ACCOUNT_ID: 'a'.repeat(32),
      CF_D1_READ_TOKEN: 'secret',
      CF_ANALYTICS_DATABASE_ID: '00000000-0000-0000-0000-000000000000',
    },
    request,
  );
  await expect(read(queries(options(['overview']))[0])).rejects.toThrow(
    /^D1 read failed.*quota\.$/,
  );
  expect(request).toHaveBeenCalledTimes(1);
});

it('labels every event with the consent tier the wire contract collects it under', () => {
  for (const [event, tier] of Object.entries(EVENT_TIERS))
    expect([event, tierOf(event)]).toEqual([event, tier]);
  expect(tierOf(THROTTLE_MARKER)).toBe('diagnostic');
});
