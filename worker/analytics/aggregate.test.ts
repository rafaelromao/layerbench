import { describe, expect, it, vi } from 'vitest';
import { priorDays, queryDay, reconcileDay, validatedRows } from './aggregate.js';

describe('daily product aggregates', () => {
  it('uses complete UTC days and weighted event counts', () => {
    expect(priorDays(Date.parse('2026-12-09T12:30:00Z'), 2)).toEqual(['2026-12-08', '2026-12-07']);
    expect(queryDay('2026-12-08')).toContain('SUM(_sample_interval)');
    expect(queryDay('2026-12-08')).toContain("timestamp < toDateTime('2026-12-09 00:00:00')");
    expect(() => queryDay('2026-02-30')).toThrow();
    expect(() => queryDay("2026-12-08'")).toThrow();
  });

  const valid = {
    data: [{ site: 'app', event: 'github_signin_completed', dimensions: '{}', estimated_count: 3 }],
  };

  it('rejects unknown or private data rather than forwarding it', () => {
    expect(validatedRows(valid)).toEqual(valid.data);
    expect(() => validatedRows({
      data: [{ ...valid.data[0], dimensions: '{"token":"secret"}' }],
    })).toThrow();
    expect(() => validatedRows({ data: Array(5001).fill(valid.data[0]) })).toThrow();
  });

  it('replaces and marks one day atomically; invalid results do not write', async () => {
    const bind = vi.fn((...values: unknown[]) => ({ bind, values }));
    const db = { prepare: vi.fn(() => ({ bind })), batch: vi.fn(async () => []) };
    await reconcileDay(db, '2026-12-08', valid, '2026-12-09T12:00:00Z');
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(db.prepare).toHaveBeenCalledTimes(3);
    await expect(reconcileDay(db, '2026-12-08', {}, '2026-12-09T12:00:00Z')).rejects.toThrow();
    expect(db.batch).toHaveBeenCalledTimes(1);
  });
});
