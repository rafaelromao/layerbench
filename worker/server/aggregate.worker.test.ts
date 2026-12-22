import { describe, expect, it, vi } from 'vitest';
import {
  aggregateRecentDays,
  priorDays,
  queryDay,
  reconcileDay,
  reconciliationDays,
  validatedRows,
} from '../../../../worker/analytics/aggregate.js';
import worker from '../../../../worker/analytics/aggregation-worker.js';

const valid = {
  rows: 1,
  data: [{ site: 'app', event: 'github_signin_completed', dimensions: '{}', estimated_count: 3 }],
};

function database() {
  const bind = vi.fn((...values: unknown[]) => ({ bind, values }));
  return { prepare: vi.fn(() => ({ bind })), batch: vi.fn(async () => []) };
}

describe('daily product aggregates', () => {
  it('refuses partial responses and absent row counts before any replacement', async () => {
    const db = database();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementationOnce(async () => Response.json(valid, { status: 206 }))
        .mockImplementation(async () => Response.json({ data: [] })),
    );
    try {
      await expect(
        aggregateRecentDays(
          {
            AGGREGATION_ENABLED: 'true',
            AGGREGATES: db,
            CF_ACCOUNT_ID: 'a'.repeat(32),
            CF_ANALYTICS_TOKEN: 'test-token',
          },
          Date.parse('2026-12-09T12:00Z'),
        ),
      ).rejects.toThrow(/SQL request.*aggregate validation/);
      expect(db.batch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('never fabricates days before collection or accepts arbitrary backfills', () => {
    const now = Date.parse('2026-12-09T12:00Z');
    expect(reconciliationDays({ FIRST_COMPLETE_DAY: '2026-12-07' }, now)).toEqual([
      '2026-12-08',
      '2026-12-07',
    ]);
    expect(reconciliationDays({ BACKFILL_DAY: '2026-11-20' }, now)).toHaveLength(8);
    expect(reconciliationDays({ BACKFILL_DAY: '2026-12-08' }, now)).toHaveLength(7);
    for (const day of ['2026-12-09', '2026-01-01', '2026-02-30'])
      expect(() => reconciliationDays({ BACKFILL_DAY: day }, now)).toThrow();
    expect(() => queryDay('2026-12-07', 'private')).toThrow();
    expect(() => validatedRows({ ...valid, rows: 2 })).toThrow();
    expect(() => validatedRows({ data: [{ ...valid.data[0], estimated_count: '' }] })).toThrow();
  });
  it('reconciles one day a run, and each day once over a night of runs', async () => {
    const queried: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        queried.push(String(init.body).split("toDateTime('")[1].slice(0, 10));
        return Response.json(valid);
      }),
    );
    const env = {
      AGGREGATION_ENABLED: 'true',
      FIRST_COMPLETE_DAY: '2026-11-01',
      BACKFILL_DAY: '2026-11-20',
      AGGREGATES: database(),
      CF_ACCOUNT_ID: 'a'.repeat(32),
      CF_ANALYTICS_TOKEN: 'test-token',
    };
    try {
      for (let minute = 17; minute <= 24; minute++) {
        const before = queried.length;
        await worker.scheduled({ scheduledTime: Date.parse(`2026-12-09T03:${minute}:00Z`) }, env);
        expect(queried.length - before).toBe(1);
      }
    } finally {
      vi.unstubAllGlobals();
    }
    expect(queried.sort()).toEqual([
      '2026-11-20',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ]);
  });
  it('uses complete UTC days and weighted event counts', () => {
    expect(priorDays(Date.parse('2026-12-09T12:30:00Z'), 2)).toEqual(['2026-12-08', '2026-12-07']);
    expect(queryDay('2026-12-08')).toContain('SUM(_sample_interval)');
    expect(queryDay('2026-12-08')).toContain("timestamp < toDateTime('2026-12-09 00:00:00')");
    expect(() => queryDay('2026-02-30')).toThrow();
    expect(() => queryDay("2026-12-08'")).toThrow();
  });

  it('rejects unknown or private data rather than forwarding it', () => {
    expect(validatedRows(valid)).toEqual(valid.data);
    expect(() =>
      validatedRows({
        data: [{ ...valid.data[0], dimensions: '{"token":"secret"}' }],
      }),
    ).toThrow();
    expect(() => validatedRows({ data: Array(5001).fill(valid.data[0]) })).toThrow();
    expect(() => validatedRows({ data: [{ ...valid.data[0], dimensions: '{' }] })).toThrow(
      'Invalid aggregate dimensions',
    );
  });

  it('preserves server-only throttling markers on either site', () => {
    const marker = {
      site: 'landing',
      event: 'ingestion_throttled',
      dimensions: '{}',
      estimated_count: 1,
    };
    expect(validatedRows({ data: [marker] })).toEqual([marker]);
    expect(() => validatedRows({ data: [{ ...marker, dimensions: '{"private":"x"}' }] })).toThrow();
  });

  it('replaces and marks one day atomically; invalid results do not write', async () => {
    const db = database();
    await reconcileDay(db, '2026-12-08', valid, '2026-12-09T12:00:00Z');
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(db.prepare).toHaveBeenCalledTimes(3);
    await expect(reconcileDay(db, '2026-12-08', {}, '2026-12-09T12:00:00Z')).rejects.toThrow();
    expect(db.batch).toHaveBeenCalledTimes(1);
  });

  it('continues reconciling other days when one fails', async () => {
    const db = database();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(async () => Response.json(valid));
    vi.stubGlobal('fetch', fetch);
    try {
      await expect(
        aggregateRecentDays(
          {
            AGGREGATION_ENABLED: 'true',
            AGGREGATES: db,
            CF_ACCOUNT_ID: 'a'.repeat(32),
            CF_ANALYTICS_TOKEN: 'test-token',
          },
          Date.parse('2026-12-09T12:00:00Z'),
        ),
      ).rejects.toThrow('2026-12-08 (SQL request)');
      expect(fetch).toHaveBeenCalledTimes(7);
      expect(db.batch).toHaveBeenCalledTimes(6);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('reports safe failure stages without leaking provider details', async () => {
    const db = database();
    db.batch.mockRejectedValueOnce(new Error('private database details'));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('private invalid JSON'))
      .mockResolvedValueOnce(Response.json({ data: [{ private: 'secret' }] }))
      .mockImplementation(async () => Response.json(valid));
    vi.stubGlobal('fetch', fetch);
    try {
      await expect(
        aggregateRecentDays(
          {
            AGGREGATION_ENABLED: 'true',
            AGGREGATES: db,
            CF_ACCOUNT_ID: 'a'.repeat(32),
            CF_ANALYTICS_TOKEN: 'test-token',
          },
          Date.parse('2026-12-09T12:00:00Z'),
        ),
      ).rejects.toThrow(
        /^Analytics aggregation failed for: 2026-12-08 \(response JSON\), 2026-12-07 \(aggregate validation\), 2026-12-06 \(D1 reconciliation\)$/,
      );
      expect(fetch).toHaveBeenCalledTimes(7);
      expect(db.batch).toHaveBeenCalledTimes(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
