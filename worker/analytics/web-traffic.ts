import { type AggregateEnv, priorDays } from './aggregate.js';

/**
 * Cloudflare Web Analytics page views, copied one site and one complete UTC day at a time into the
 * private D1 aggregates, so the dashboards read a single store and keep history past the
 * provider's 184 days. Only counts leave Cloudflare: countries, the first path segment, the
 * referring host and the device type. A failed or truncated answer never replaces a day.
 */
export type TrafficSite = 'app' | 'landing';
export type TrafficKind = 'total' | 'country' | 'path' | 'referrer' | 'device';

export interface TrafficRow {
  kind: TrafficKind;
  key: string;
  page_views: number;
  visits: number;
}

interface Statement {
  bind(...values: unknown[]): Statement;
}
interface TrafficDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}

export interface TrafficEnv extends AggregateEnv {
  WEB_ANALYTICS_FIRST_DAY?: string;
  WEB_ANALYTICS_APP_TAG?: string;
  WEB_ANALYTICS_LANDING_TAG?: string;
}

const DAY_MS = 86_400_000;
const MAX_BYTES = 1024 * 1024;
const TAG = /^[0-9a-f]{32}$/i;
/** More rows than a day can legitimately have: a full group is a truncated answer, not a result. */
const FETCH_LIMIT = { country: 260, path: 1000, referrer: 500, device: 20 } as const;
/** What a day keeps. The rest of a long tail folds into one row, so totals stay whole. */
const KEEP = { country: 260, path: 50, referrer: 30, device: 20 } as const;
export const OTHER = '(other)';
const GROUPS = ['total', 'country', 'path', 'referrer', 'device'] as const;

export const WEB_QUERY = `query WebTraffic($account: String!, $tag: String!, $start: Time!, $end: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    total: rumPageloadEventsAdaptiveGroups(limit: 1, filter: { siteTag: $tag, datetime_geq: $start, datetime_lt: $end }) {
      count sum { visits } avg { sampleInterval } }
    country: rumPageloadEventsAdaptiveGroups(limit: ${FETCH_LIMIT.country}, filter: { siteTag: $tag, datetime_geq: $start, datetime_lt: $end }) {
      count sum { visits } avg { sampleInterval } dimensions { countryName } }
    path: rumPageloadEventsAdaptiveGroups(limit: ${FETCH_LIMIT.path}, filter: { siteTag: $tag, datetime_geq: $start, datetime_lt: $end }) {
      count sum { visits } avg { sampleInterval } dimensions { requestPath } }
    referrer: rumPageloadEventsAdaptiveGroups(limit: ${FETCH_LIMIT.referrer}, filter: { siteTag: $tag, datetime_geq: $start, datetime_lt: $end }) {
      count sum { visits } avg { sampleInterval } dimensions { refererHost } }
    device: rumPageloadEventsAdaptiveGroups(limit: ${FETCH_LIMIT.device}, filter: { siteTag: $tag, datetime_geq: $start, datetime_lt: $end }) {
      count sum { visits } avg { sampleInterval } dimensions { deviceType } }
  } }
}`;

function validDay(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid UTC day');
  const start = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== day)
    throw new Error('Invalid UTC day');
  return day;
}

export function trafficVariables(account: string, tag: string, day: string) {
  validDay(day);
  if (!TAG.test(account) || !TAG.test(tag)) throw new Error('Invalid account or site');
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
  return { account, tag, start: `${day}T00:00:00Z`, end: `${next}T00:00:00Z` };
}

/** Only the first path segment: share, snapshot and layout identifiers never leave the provider. */
export function pathKey(value: unknown): string {
  const first = typeof value === 'string' ? value.split(/[?#]/)[0].split('/').find(Boolean) : '';
  if (first === undefined || first === '') return '/';
  return /^[a-z][a-z-]{0,23}$/.test(first) ? `/${first}` : '/other';
}

export function countryKey(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9]{2}$/.test(value) ? value.toUpperCase() : 'XX';
}

export function referrerKey(value: unknown): string {
  if (typeof value !== 'string' || !value) return 'direct';
  const host = value.toLowerCase();
  return /^[a-z0-9]([a-z0-9.-]{0,98}[a-z0-9])?$/.test(host) ? host : 'other';
}

export function deviceKey(value: unknown): string {
  return typeof value === 'string' && /^[a-z]{1,16}$/i.test(value)
    ? value.toLowerCase()
    : 'unknown';
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('Invalid traffic count');
  return value;
}

interface Group {
  count: unknown;
  sum?: { visits?: unknown };
  avg?: { sampleInterval?: unknown };
  dimensions?: Record<string, unknown>;
}

/** Sampling weights estimate the real count, as `_sample_interval` does for event counts. */
function estimate(group: Group): { page_views: number; visits: number } {
  const weight = group.avg?.sampleInterval ?? 1;
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 1)
    throw new Error('Invalid sample interval');
  const count = number(group.count);
  if (!Number.isSafeInteger(count)) throw new Error('Invalid traffic count');
  return {
    page_views: Math.round(count * weight),
    visits: Math.round(number(group.sum?.visits ?? 0) * weight),
  };
}

/** Fail closed on errors, extra accounts, truncation or odd values, rather than store half a day. */
export function validatedTraffic(value: unknown): TrafficRow[] {
  const body = value as {
    errors?: unknown;
    data?: { viewer?: { accounts?: Record<string, unknown>[] } };
  } | null;
  if (!body || typeof body !== 'object') throw new Error('Invalid traffic response');
  if (Array.isArray(body.errors) ? body.errors.length : body.errors)
    throw new Error('Traffic query failed');
  const accounts = body.data?.viewer?.accounts;
  if (!Array.isArray(accounts) || accounts.length !== 1)
    throw new Error('Invalid traffic response');
  const account = accounts[0];
  const groups = Object.fromEntries(
    GROUPS.map((name) => {
      const rows = account[name];
      if (!Array.isArray(rows)) throw new Error('Invalid traffic response');
      return [name, rows as Group[]];
    }),
  ) as Record<(typeof GROUPS)[number], Group[]>;
  if (groups.total.length > 1) throw new Error('Invalid traffic total');
  const total = groups.total[0] ? estimate(groups.total[0]) : { page_views: 0, visits: 0 };
  const out: TrafficRow[] = [{ kind: 'total', key: '', ...total }];
  const dimension = {
    country: 'countryName',
    path: 'requestPath',
    referrer: 'refererHost',
    device: 'deviceType',
  } as const;
  const normalize = {
    country: countryKey,
    path: pathKey,
    referrer: referrerKey,
    device: deviceKey,
  } as const;
  for (const kind of ['country', 'path', 'referrer', 'device'] as const) {
    const rows = groups[kind];
    if (rows.length >= FETCH_LIMIT[kind]) throw new Error('Traffic limit exceeded');
    const merged = new Map<string, { page_views: number; visits: number }>();
    for (const row of rows) {
      if (row === null || typeof row !== 'object' || !row.dimensions)
        throw new Error('Invalid traffic row');
      const key = normalize[kind](row.dimensions[dimension[kind]]);
      const counts = estimate(row);
      const previous = merged.get(key) ?? { page_views: 0, visits: 0 };
      merged.set(key, {
        page_views: previous.page_views + counts.page_views,
        visits: previous.visits + counts.visits,
      });
    }
    const ranked = [...merged].sort(
      (a, b) => b[1].page_views - a[1].page_views || a[0].localeCompare(b[0]),
    );
    const kept = ranked.slice(0, KEEP[kind]);
    const rest = ranked.slice(KEEP[kind]);
    if (rest.length)
      kept.push([
        OTHER,
        {
          page_views: rest.reduce((n, [, r]) => n + r.page_views, 0),
          visits: rest.reduce((n, [, r]) => n + r.visits, 0),
        },
      ]);
    for (const [key, counts] of kept)
      if (counts.page_views > 0 || counts.visits > 0) out.push({ kind, key, ...counts });
  }
  return out;
}

class TrafficWriteError extends Error {}

export async function reconcileTraffic(
  db: TrafficDatabase,
  day: string,
  site: TrafficSite,
  rows: TrafficRow[],
  refreshedAt: string,
): Promise<void> {
  validDay(day);
  if (site !== 'app' && site !== 'landing') throw new Error('Invalid site');
  const payload = JSON.stringify(rows);
  if (new TextEncoder().encode(payload).byteLength > MAX_BYTES)
    throw new Error('Traffic payload limit exceeded');
  try {
    await db.batch([
      db.prepare('DELETE FROM web_traffic WHERE day = ? AND site = ?').bind(day, site),
      db
        .prepare(
          'INSERT INTO web_traffic (day, site, kind, key, page_views, visits) ' +
            "SELECT ?, ?, json_extract(value, '$.kind'), json_extract(value, '$.key'), " +
            "json_extract(value, '$.page_views'), json_extract(value, '$.visits') FROM json_each(?)",
        )
        .bind(day, site, payload),
      db
        .prepare(
          'INSERT INTO web_traffic_days (day, site, refreshed_at) VALUES (?, ?, ?) ' +
            'ON CONFLICT(day, site) DO UPDATE SET refreshed_at = excluded.refreshed_at',
        )
        .bind(day, site, refreshedAt),
    ]);
  } catch {
    throw new TrafficWriteError('D1 reconciliation failed');
  }
}

/** The complete UTC days still worth refreshing, never earlier than the first full day counted. */
export function trafficDays(env: TrafficEnv, timestamp: number): string[] {
  if (!env.WEB_ANALYTICS_FIRST_DAY) return [];
  const first = validDay(env.WEB_ANALYTICS_FIRST_DAY);
  return priorDays(timestamp).filter((day) => day >= first);
}

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty response');
  let size = 0;
  let body = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error('Response too large');
    }
    body += decoder.decode(chunk.value, { stream: true });
  }
  body += decoder.decode();
  return JSON.parse(body);
}

export function trafficConfigured(env: TrafficEnv): boolean {
  return Boolean(
    env.WEB_ANALYTICS_FIRST_DAY && (env.WEB_ANALYTICS_APP_TAG || env.WEB_ANALYTICS_LANDING_TAG),
  );
}

/** One day for each of the nightly runs after the event reconciliation's own. */
export async function aggregateWebTraffic(
  env: TrafficEnv,
  timestamp: number,
  run?: number,
): Promise<void> {
  if (env.AGGREGATION_ENABLED !== 'true' || !trafficConfigured(env)) return;
  if (!env.AGGREGATES || !env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN)
    throw new Error('Web traffic is not configured');
  const days = trafficDays(env, timestamp);
  const todo = run === undefined ? days : days.slice(run, run + 1);
  const sites = [
    ['app', env.WEB_ANALYTICS_APP_TAG],
    ['landing', env.WEB_ANALYTICS_LANDING_TAG],
  ] as const;
  const failed: string[] = [];
  for (const day of todo) {
    for (const [site, tag] of sites) {
      if (!tag) continue;
      let stage = 'GraphQL request';
      try {
        const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query: WEB_QUERY,
            variables: trafficVariables(env.CF_ACCOUNT_ID, tag, day),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        });
        if (response.status !== 200) throw new Error('Traffic query failed');
        stage = 'GraphQL response';
        const body = await boundedJson(response);
        stage = 'traffic validation';
        const rows = validatedTraffic(body);
        stage = 'D1 reconciliation';
        await reconcileTraffic(env.AGGREGATES, day, site, rows, new Date(timestamp).toISOString());
      } catch {
        failed.push(`${site} ${day} (${stage})`);
      }
    }
  }
  if (failed.length) throw new Error(`Web traffic failed for: ${failed.join(', ')}`);
}
