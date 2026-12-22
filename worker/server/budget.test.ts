import { readFileSync } from 'node:fs';
import { BUNDLED_IDS } from '@layerbench/core';
import { expect, it } from 'vitest';
import { MAX_ROWS, reconcileDay } from '../../../../worker/analytics/aggregate.js';
import { RESERVE } from '../../../../worker/analytics/budget.js';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

it('reconciles weighted page buckets once and rolls back an invalid replacement', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync('../../worker/analytics/migrations/0001_daily_events.sql', 'utf8'));
    const store = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => ({
          bind: () => {
            throw Error('already bound');
          },
          run: () => db.prepare(sql).run(...(args as string[])),
        }),
      }),
      batch: async (statements: unknown[]) => {
        db.exec('BEGIN');
        try {
          for (const statement of statements as { run(): void }[]) statement.run();
          db.exec('COMMIT');
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      },
    };
    const day = '2026-12-12';
    const row = {
      site: 'landing',
      event: 'page_loaded',
      dimensions: '{"source":"unknown","duration":"100-500ms"}',
      estimated_count: '5',
    };
    for (const count of ['4', '5', '5'])
      await reconcileDay(store, day, { data: [{ ...row, estimated_count: count }] }, day);
    await expect(reconcileDay(store, day, { data: [row, row] }, day)).rejects.toThrow(
      'D1 reconciliation failed',
    );
    expect(db.prepare('SELECT estimated_count FROM daily_events').all()).toEqual([
      { estimated_count: 5 },
    ]);
    await reconcileDay(store, day, { data: [] }, day);
    expect(db.prepare('SELECT day FROM daily_events').all()).toEqual([]);
    expect(db.prepare('SELECT day FROM aggregated_days').all()).toEqual([{ day }]);
  } finally {
    db.close();
  }
});

it('caps each UTC site independently even after repeated rejected reservations', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync('../../worker/analytics/migrations/0002_budget.sql', 'utf8'));
    const reserve = db.prepare(RESERVE);
    for (let i = 1; i <= 1000; i++) expect(reserve.get('app')?.batches).toBe(i);
    expect(reserve.get('app')).toBeUndefined();
    expect(reserve.get('app')).toBeUndefined();
    expect(reserve.get('landing')?.batches).toBe(1);
    expect(db.prepare('SELECT SUM(batches) AS total FROM ingestion_budget').get()?.total).toBe(
      1001,
    );
  } finally {
    db.close();
  }
});
it('reserves room for every ordered pair plus non-pair dimensions on both sites', () => {
  expect((BUNDLED_IDS.length + 2) ** 2 + 500).toBeLessThanOrEqual(MAX_ROWS);
});
