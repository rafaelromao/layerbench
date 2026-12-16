import { parseEvent, siteAllows, THROTTLE_MARKER } from '../../apps/web/src/analytics/events.js';
import { BUNDLED_IDS } from '../../packages/core/src/layouts/bundled-ids.js';

interface Statement {
  bind(...values: unknown[]): Statement;
}
interface AggregateDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}

export interface AggregateEnv {
  FIRST_COMPLETE_DAY?: string;
  BACKFILL_DAY?: string;
  DATASET?: string;
  AGGREGATION_ENABLED?: string;
  AGGREGATES?: AggregateDatabase;
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
}

// Includes every ordered pair of bundled IDs and two anonymous layout classes.
export const MAX_ROWS = 2500;
const MAX_BYTES = 1024 * 1024;
const DAY_MS = 86_400_000;
/**
 * The seven retried days and one backfill, a run each: all of them in one run took more CPU than
 * a Free cron run is allowed (10 ms).
 */
export const RUNS_PER_NIGHT = 8;
const PUBLIC_IDS = new Set(BUNDLED_IDS);

export function priorDays(timestamp: number, days = 7): string[] {
  const midnight = Math.floor(timestamp / DAY_MS) * DAY_MS;
  return Array.from({ length: days }, (_, i) =>
    new Date(midnight - (i + 1) * DAY_MS).toISOString().slice(0, 10),
  );
}

/** Reconcile complete UTC days; sampling weights estimate the original event count. */
export function queryDay(day: string, dataset = 'layerbench_events_v1'): string {
  if (!['layerbench_events_v1', 'layerbench_events_staging_v1'].includes(dataset))
    throw Error('Invalid dataset');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid UTC day');
  const start = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== day)
    throw new Error('Invalid UTC day');
  const next = new Date(start.getTime() + DAY_MS).toISOString().slice(0, 10);
  return [
    'SELECT blob1 AS site, blob2 AS event, blob3 AS dimensions,',
    `SUM(_sample_interval) AS estimated_count FROM ${dataset}`,
    `WHERE timestamp >= toDateTime('${day} 00:00:00')`,
    `AND timestamp < toDateTime('${next} 00:00:00')`,
    'GROUP BY blob1, blob2, blob3',
    `LIMIT ${MAX_ROWS + 1} FORMAT JSON`,
  ].join(' ');
}

interface Row {
  site: 'app' | 'landing';
  event: string;
  dimensions: string;
  estimated_count: number;
}

/** Fail closed rather than overwriting a complete day with invalid or truncated results. */
export function validatedRows(value: unknown): Row[] {
  if (typeof value !== 'object' || value === null || !('data' in value))
    throw new Error('Invalid aggregation response');
  const data = value.data;
  if ('rows' in value && Array.isArray(data) && Number(value.rows) !== data.length)
    throw Error('Incomplete response');
  if (!Array.isArray(data) || data.length > MAX_ROWS) throw new Error('Aggregation limit exceeded');
  const rows: Row[] = [];
  for (const row of data) {
    if (row === null || typeof row !== 'object') throw new Error('Invalid aggregate row');
    if (row.site !== 'app' && row.site !== 'landing') throw new Error('Invalid aggregate site');
    if (typeof row.dimensions !== 'string') throw new Error('Invalid aggregate dimensions');
    let dimensions: unknown;
    try {
      dimensions = JSON.parse(row.dimensions);
    } catch {
      throw new Error('Invalid aggregate dimensions');
    }
    const marker = row.event === THROTTLE_MARKER && row.dimensions === '{}';
    const event = marker ? null : parseEvent({ name: row.event, dimensions }, PUBLIC_IDS);
    if (!marker && (!event || !siteAllows(row.site, event.name)))
      throw new Error('Invalid aggregate event');
    const count =
      typeof row.estimated_count === 'string' && /^\d+$/.test(row.estimated_count)
        ? Number(row.estimated_count)
        : row.estimated_count;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0)
      throw new Error('Invalid aggregate count');
    rows.push({
      site: row.site,
      event: event?.name ?? THROTTLE_MARKER,
      dimensions: JSON.stringify(event?.dimensions ?? {}),
      estimated_count: count,
    });
  }
  return rows;
}

class AggregateWriteError extends Error {}

export async function reconcileDay(
  db: AggregateDatabase,
  day: string,
  response: unknown,
  refreshedAt: string,
): Promise<void> {
  queryDay(day);
  const rows = validatedRows(response);
  const payload = JSON.stringify(rows);
  if (new TextEncoder().encode(payload).byteLength > MAX_BYTES)
    throw new Error('Aggregate payload limit exceeded');
  // D1 batch is atomic: an unsuccessful insert leaves the previous day's data intact.
  try {
    await db.batch([
      db.prepare('DELETE FROM daily_events WHERE day = ?').bind(day),
      db
        .prepare(
          'INSERT INTO daily_events (day, site, event, dimensions, estimated_count) ' +
            "SELECT ?, json_extract(value, '$.site'), json_extract(value, '$.event'), " +
            "json_extract(value, '$.dimensions'), json_extract(value, '$.estimated_count') " +
            'FROM json_each(?)',
        )
        .bind(day, payload),
      db
        .prepare(
          'INSERT INTO aggregated_days (day, refreshed_at) VALUES (?, ?) ' +
            'ON CONFLICT(day) DO UPDATE SET refreshed_at = excluded.refreshed_at',
        )
        .bind(day, refreshedAt),
    ]);
  } catch {
    // Provider errors can contain data or credentials. Keep diagnostics fixed and safe.
    throw new AggregateWriteError('D1 reconciliation failed');
  }
}

export function reconciliationDays(env: AggregateEnv, timestamp: number) {
  const days = priorDays(timestamp);
  if (env.FIRST_COMPLETE_DAY) queryDay(env.FIRST_COMPLETE_DAY);
  if (env.BACKFILL_DAY) {
    queryDay(env.BACKFILL_DAY);
    if (
      !priorDays(timestamp, 80).includes(env.BACKFILL_DAY) ||
      (env.FIRST_COMPLETE_DAY && env.BACKFILL_DAY < env.FIRST_COMPLETE_DAY)
    )
      throw Error('Backfill must be a complete covered day within 80 days');
    if (!days.includes(env.BACKFILL_DAY)) days.push(env.BACKFILL_DAY);
  }
  return days.filter((day) => !env.FIRST_COMPLETE_DAY || day >= env.FIRST_COMPLETE_DAY);
}

export async function aggregateRecentDays(
  env: AggregateEnv,
  timestamp: number,
  run?: number,
): Promise<void> {
  if (env.AGGREGATION_ENABLED !== 'true') return;
  if (!env.AGGREGATES || !env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN)
    throw new Error('Analytics aggregation is not configured');
  if (!/^[0-9a-f]{32}$/i.test(env.CF_ACCOUNT_ID)) throw new Error('Invalid account configuration');
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`;
  const failed: string[] = [];
  const days = reconciliationDays(env, timestamp);
  for (const day of run === undefined ? days : days.slice(run, run + 1)) {
    let stage = 'SQL request';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`,
          'Content-Type': 'text/plain',
        },
        body: queryDay(day, env.DATASET),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status !== 200 || response.headers.has('Content-Range'))
        throw new Error('Analytics SQL query failed');
      stage = 'SQL response read';
      const reader = response.body?.getReader();
      if (!reader) throw Error('Empty response');
      let size = 0;
      let body = '';
      const decoder = new TextDecoder('utf-8', { fatal: true });
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > MAX_BYTES) {
          stage = 'response size limit';
          await reader.cancel();
          throw Error('Response too large');
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
      body += decoder.decode();
      stage = 'response JSON';
      const data: unknown = JSON.parse(body);
      stage = 'aggregate validation';
      if (
        !data ||
        typeof data !== 'object' ||
        !('rows' in data) ||
        !Number.isSafeInteger(data.rows)
      )
        throw Error('Missing SQL row count');
      await reconcileDay(env.AGGREGATES, day, data, new Date(timestamp).toISOString());
    } catch (error) {
      failed.push(`${day} (${error instanceof AggregateWriteError ? 'D1 reconciliation' : stage})`);
    }
  }
  if (failed.length) throw new Error(`Analytics aggregation failed for: ${failed.join(', ')}`);
}
