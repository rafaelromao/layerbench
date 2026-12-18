import { EVENT_TIERS, THROTTLE_MARKER } from '../../apps/web/src/analytics/events.js';
import { renderDashboardPage } from './dashboard-page.js';

const DAY_MS = 86_400_000;
const DETAIL_LIMIT = 2500;
const WEB_LIMIT = 6000;
const MIN_TOKEN_LENGTH = 32;

export type Site = 'app' | 'landing';
export type SiteFilter = Site | 'both';

export interface DashboardEnv {
  DASHBOARD_ENABLED?: string;
  DASHBOARD_TOKEN?: string;
  AGGREGATES?: DashboardDatabase;
}

interface DashboardResult {
  results?: unknown;
}

interface DashboardStatement {
  bind(...values: unknown[]): DashboardStatement;
  all(): Promise<DashboardResult>;
}

export interface DashboardDatabase {
  prepare(sql: string): DashboardStatement;
}

export interface DashboardOptions {
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  site: SiteFilter;
  preset: string;
  today: string;
}

export interface DayRow {
  day: string;
  refreshed_at: string;
}

export interface DailyRow {
  day: string;
  site: Site;
  estimated_events: number;
}

export interface EventRow {
  site: Site;
  event: string;
  estimated_events: number;
}

export interface DetailRow {
  day: string;
  site: Site;
  event: string;
  dimensions: string;
  estimated_events: number;
}

export interface ThrottleRow {
  day: string;
  site: Site;
  estimated_events: number;
}

export interface BudgetRow {
  day: string;
  site: Site;
  batches: number;
}

export type WebKind = 'country' | 'path' | 'referrer' | 'device';

export interface WebDayRow {
  day: string;
  site: Site;
  page_views: number;
  visits: number;
}

export interface WebBreakdownRow {
  day: string;
  site: Site;
  kind: WebKind;
  key: string;
  page_views: number;
  visits: number;
}

/** Cloudflare Web Analytics page views, copied nightly. Absent when the tables are not there yet. */
export interface WebData {
  available: boolean;
  /** Site-days that were reconciled, so a day without a row is unknown and never zero. */
  days: { day: string; site: Site }[];
  daily: WebDayRow[];
  breakdowns: WebBreakdownRow[];
  truncated: boolean;
}

export interface DashboardData {
  meta: {
    from: string;
    to: string;
    today: string;
    site: SiteFilter;
    preset: string;
    missing: string[];
    throttled: ThrottleRow[];
    detailLimit: number;
    detailsTruncated: boolean;
    partial: boolean;
    note: string;
    tiers: Record<string, string>;
  };
  days: DayRow[];
  daily: DailyRow[];
  events: EventRow[];
  details: DetailRow[];
  budget: BudgetRow[];
  web: WebData;
}

export class DashboardInputError extends Error {}

const dayString = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function parseDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DashboardInputError('Invalid UTC date');
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(ms) || dayString(ms) !== value)
    throw new DashboardInputError('Invalid UTC date');
  return ms;
}

export function parseOptions(url: URL, now = Date.now()): DashboardOptions {
  const params = url.searchParams;
  for (const key of params.keys()) {
    if (!['site', 'last', 'from', 'to', 'format', 'dataset'].includes(key))
      throw new DashboardInputError('Unknown query parameter');
  }
  if (params.has('format')) {
    if (url.pathname !== '/export' || !['csv', 'json'].includes(params.get('format') ?? ''))
      throw new DashboardInputError('Invalid export format');
  }
  if (params.has('dataset')) {
    if (url.pathname !== '/export' || !['events', 'web'].includes(params.get('dataset') ?? ''))
      throw new DashboardInputError('Invalid export dataset');
  }
  if ([...params.keys()].some((key, index, keys) => keys.indexOf(key) !== index))
    throw new DashboardInputError('Repeated query parameter');
  const today = dayString(Math.floor(now / DAY_MS) * DAY_MS);
  const todayMs = parseDay(today);
  const site = params.get('site') ?? 'both';
  if (site !== 'both' && site !== 'app' && site !== 'landing')
    throw new DashboardInputError('Invalid site');
  const last = params.get('last');
  const from = params.get('from');
  const to = params.get('to');
  if (last !== null && (from !== null || to !== null))
    throw new DashboardInputError('Choose a quick range or custom dates, not both');
  let startMs: number;
  let endMs: number;
  let preset = 'custom';
  if (last !== null) {
    if (!/^[1-9]\d{0,2}d$/.test(last)) throw new DashboardInputError('Invalid quick range');
    const days = Number.parseInt(last, 10);
    if (days < 1 || days > 366) throw new DashboardInputError('Invalid quick range');
    endMs = todayMs - DAY_MS;
    startMs = endMs - (days - 1) * DAY_MS;
    preset = last;
  } else if (from !== null || to !== null) {
    if (from === null || to === null)
      throw new DashboardInputError('Set both the start and end dates');
    startMs = parseDay(from);
    endMs = parseDay(to);
    if (endMs > todayMs) throw new DashboardInputError('End date cannot be in the future');
    if (startMs > endMs || endMs - startMs >= 366 * DAY_MS)
      throw new DashboardInputError('Invalid date range (maximum 366 days)');
  } else {
    endMs = todayMs - DAY_MS;
    startMs = endMs - 29 * DAY_MS;
    preset = '30d';
  }
  return {
    from: dayString(startMs),
    to: dayString(endMs),
    fromMs: startMs,
    toMs: endMs,
    site,
    preset,
    today,
  };
}

interface Query {
  sql: string;
  params: unknown[];
}

export function queries(options: DashboardOptions): {
  days: Query;
  throttled: Query;
  daily: Query;
  events: Query;
  details: Query;
  budget: Query;
  webDays: Query;
  webDaily: Query;
  webBreakdowns: Query;
} {
  const siteClause = options.site === 'both' ? '' : ' AND site = ?';
  const siteParams = options.site === 'both' ? [] : [options.site];
  const range = [options.from, options.to];
  const budgetFrom = dayString(Math.max(options.fromMs, options.toMs - 6 * DAY_MS));
  return {
    days: {
      sql: 'SELECT day, refreshed_at FROM aggregated_days WHERE day BETWEEN ? AND ? ORDER BY day',
      params: range,
    },
    throttled: {
      sql: `SELECT day, site, SUM(estimated_count) AS estimated_events FROM daily_events WHERE day BETWEEN ? AND ? AND event = ?${siteClause} GROUP BY day, site ORDER BY day, site`,
      params: [...range, THROTTLE_MARKER, ...siteParams],
    },
    daily: {
      sql: `SELECT day, site, SUM(estimated_count) AS estimated_events FROM daily_events WHERE day BETWEEN ? AND ? AND event <> ?${siteClause} GROUP BY day, site ORDER BY day, site`,
      params: [...range, THROTTLE_MARKER, ...siteParams],
    },
    events: {
      sql: `SELECT site, event, SUM(estimated_count) AS estimated_events FROM daily_events WHERE day BETWEEN ? AND ? AND event <> ?${siteClause} GROUP BY site, event ORDER BY estimated_events DESC, site, event`,
      params: [...range, THROTTLE_MARKER, ...siteParams],
    },
    details: {
      sql: `SELECT day, site, event, dimensions, estimated_count AS estimated_events FROM daily_events WHERE day BETWEEN ? AND ? AND event <> ?${siteClause} ORDER BY day, site, event, dimensions LIMIT ${DETAIL_LIMIT + 1}`,
      params: [...range, THROTTLE_MARKER, ...siteParams],
    },
    budget: {
      sql: `SELECT day, site, batches FROM ingestion_budget WHERE day BETWEEN ? AND ?${siteClause} ORDER BY day DESC, site`,
      params: [budgetFrom, options.to, ...siteParams],
    },
    webDays: {
      sql: `SELECT day, site FROM web_traffic_days WHERE day BETWEEN ? AND ?${siteClause} ORDER BY day, site`,
      params: [...range, ...siteParams],
    },
    webDaily: {
      sql: `SELECT day, site, page_views, visits FROM web_traffic WHERE day BETWEEN ? AND ? AND kind = 'total'${siteClause} ORDER BY day, site`,
      params: [...range, ...siteParams],
    },
    webBreakdowns: {
      sql: `SELECT day, site, kind, key, page_views, visits FROM web_traffic WHERE day BETWEEN ? AND ? AND kind <> 'total'${siteClause} ORDER BY day, site, kind, page_views DESC, key LIMIT ${WEB_LIMIT + 1}`,
      params: [...range, ...siteParams],
    },
  };
}

function rows(result: DashboardResult): Record<string, unknown>[] {
  if (!Array.isArray(result.results)) throw new Error('Invalid D1 result');
  return result.results.map((row) => {
    if (row === null || typeof row !== 'object') throw new Error('Invalid D1 row');
    return row as Record<string, unknown>;
  });
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid D1 text');
  return value;
}

function site(value: unknown): Site {
  if (value !== 'app' && value !== 'landing') throw new Error('Invalid D1 site');
  return value;
}

function count(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error('Invalid D1 count');
  return number;
}

function integer(value: unknown): number {
  const number = count(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > 1000)
    throw new Error('Invalid D1 budget');
  return number;
}

const NOTE =
  'Sampling-weighted accepted events, not visitors. Optional events are opt-in. Missing days are unknown, not zero. Web traffic is Cloudflare Web Analytics page views and countries, an estimate from browsers that run its script, not unique visitors.';

const WEB_KINDS = new Set<string>(['country', 'path', 'referrer', 'device']);

function webKind(value: unknown): WebKind {
  if (typeof value !== 'string' || !WEB_KINDS.has(value)) throw new Error('Invalid D1 web kind');
  return value as WebKind;
}

async function loadWeb(db: DashboardDatabase, q: ReturnType<typeof queries>): Promise<WebData> {
  let results: DashboardResult[];
  try {
    results = await Promise.all(
      [q.webDays, q.webDaily, q.webBreakdowns].map((query) =>
        db
          .prepare(query.sql)
          .bind(...query.params)
          .all(),
      ),
    );
  } catch {
    // The page-view tables arrive with a migration. Until then everything else still works.
    return { available: false, days: [], daily: [], breakdowns: [], truncated: false };
  }
  const [dayResult, dailyResult, breakdownResult] = results;
  const all = rows(breakdownResult).map((row) => ({
    day: text(row.day),
    site: site(row.site),
    kind: webKind(row.kind),
    key: text(row.key),
    page_views: count(row.page_views),
    visits: count(row.visits),
  }));
  const truncated = all.length > WEB_LIMIT;
  return {
    available: true,
    days: rows(dayResult).map((row) => ({ day: text(row.day), site: site(row.site) })),
    daily: rows(dailyResult).map((row) => ({
      day: text(row.day),
      site: site(row.site),
      page_views: count(row.page_views),
      visits: count(row.visits),
    })),
    breakdowns: truncated ? all.slice(0, WEB_LIMIT) : all,
    truncated,
  };
}

export async function loadData(
  db: DashboardDatabase,
  options: DashboardOptions,
): Promise<DashboardData> {
  const q = queries(options);
  const [[dayResult, throttleResult, dailyResult, eventResult, detailResult, budgetResult], web] =
    await Promise.all([
      Promise.all(
        [q.days, q.throttled, q.daily, q.events, q.details, q.budget].map((query) =>
          db
            .prepare(query.sql)
            .bind(...query.params)
            .all(),
        ),
      ),
      loadWeb(db, q),
    ]);
  const dayRows = rows(dayResult).map((row) => ({
    day: text(row.day),
    refreshed_at: text(row.refreshed_at),
  }));
  const throttled = rows(throttleResult).map((row) => ({
    day: text(row.day),
    site: site(row.site),
    estimated_events: count(row.estimated_events),
  }));
  const daily = rows(dailyResult).map((row) => ({
    day: text(row.day),
    site: site(row.site),
    estimated_events: count(row.estimated_events),
  }));
  const events = rows(eventResult).map((row) => ({
    site: site(row.site),
    event: text(row.event),
    estimated_events: count(row.estimated_events),
  }));
  const allDetails = rows(detailResult).map((row) => ({
    day: text(row.day),
    site: site(row.site),
    event: text(row.event),
    dimensions: text(row.dimensions),
    estimated_events: count(row.estimated_events),
  }));
  const detailsTruncated = allDetails.length > DETAIL_LIMIT;
  const details = detailsTruncated ? allDetails.slice(0, DETAIL_LIMIT) : allDetails;
  const budget = rows(budgetResult).map((row) => ({
    day: text(row.day),
    site: site(row.site),
    batches: integer(row.batches),
  }));
  const reconciled = new Set(dayRows.map((row) => row.day));
  const missing: string[] = [];
  for (let day = options.fromMs; day <= options.toMs; day += DAY_MS) {
    const value = dayString(day);
    if (!reconciled.has(value)) missing.push(value);
  }
  const partial =
    options.to === options.today || missing.length > 0 || throttled.length > 0 || detailsTruncated;
  return {
    meta: {
      from: options.from,
      to: options.to,
      today: options.today,
      site: options.site,
      preset: options.preset,
      missing,
      throttled,
      detailLimit: DETAIL_LIMIT,
      detailsTruncated,
      partial,
      note: NOTE,
      tiers: EVENT_TIERS,
    },
    days: dayRows,
    daily,
    events,
    details,
    budget,
    web,
  };
}

const encoder = new TextEncoder();

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

export async function tokenMatches(presented: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(presented), digest(expected)]);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

function presentedToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const basic = /^Basic\s+(\S+)$/i.exec(header);
  if (basic) {
    try {
      const decoded = atob(basic[1]);
      const separator = decoded.indexOf(':');
      if (separator < 0) return null;
      return decoded.slice(separator + 1);
    } catch {
      return null;
    }
  }
  const bearer = /^Bearer\s+(\S+)$/i.exec(header);
  return bearer ? bearer[1] : null;
}

function baseHeaders(): Headers {
  return new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'interest-cohort=()',
  });
}

function textResponse(status: number, message: string): Response {
  const headers = baseHeaders();
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(message, { status, headers });
}

async function authorize(request: Request, secret: string | undefined): Promise<Response | null> {
  if (!secret || secret.length < MIN_TOKEN_LENGTH)
    return textResponse(503, 'Dashboard unavailable');
  const presented = presentedToken(request);
  if (!presented || !(await tokenMatches(presented, secret))) {
    const headers = baseHeaders();
    headers.set('WWW-Authenticate', 'Basic realm="LayerBench Analytics", charset="UTF-8"');
    headers.set('Content-Type', 'text/plain; charset=utf-8');
    return new Response('Authentication required', { status: 401, headers });
  }
  return null;
}

function escapeCsv(value: unknown): string {
  const string = String(value);
  return `"${/^\s*[=+@-]/.test(string) ? "'" : ''}${string.replaceAll('"', '""')}"`;
}

function exportRow(row: DetailRow): Record<string, string | number> {
  const tier = EVENT_TIERS[row.event as keyof typeof EVENT_TIERS] ?? 'optional';
  return {
    period: row.day,
    site: row.site,
    event: row.event,
    detail: row.dimensions,
    estimated_events: row.estimated_events,
    tier,
  };
}

export function exportPayload(data: DashboardData, format: 'csv' | 'json'): string {
  const metadata = {
    from: data.meta.from,
    to: data.meta.to,
    site: data.meta.site,
    missing: data.meta.missing,
    throttled: data.meta.throttled,
    partial: data.meta.partial,
    details_truncated: data.meta.detailsTruncated,
    note:
      data.meta.note +
      (data.meta.detailsTruncated
        ? ` Detail rows are limited to ${data.meta.detailLimit}; shorten the range for a complete export.`
        : ''),
  };
  const exported = data.details.map(exportRow);
  if (format === 'json') return JSON.stringify({ metadata, data: exported }, null, 2);
  const columns = [
    'period',
    'site',
    'event',
    'detail',
    'estimated_events',
    'tier',
    'from',
    'to',
    'partial',
    'missing_days',
    'throttled_days',
    'details_truncated',
  ];
  const lines = (exported.length ? exported : [null]).map((row) =>
    [
      ...(row ? Object.values(row) : Array(6).fill('')),
      metadata.from,
      metadata.to,
      metadata.partial,
      data.meta.missing.join(';'),
      data.meta.throttled.map((item) => `${item.site}:${item.day}`).join(';'),
      data.meta.detailsTruncated,
    ]
      .map(escapeCsv)
      .join(','),
  );
  return [columns.join(','), ...lines].join('\n');
}

/** Page views: each reconciled day's totals, countries, pages, referrers and devices. */
export function exportWeb(data: DashboardData, format: 'csv' | 'json'): string {
  const { web } = data;
  const reconciledDays = new Set(web.days.map((d) => d.day)).size;
  const rows = [
    ...web.daily.map((r) => ({
      period: r.day,
      site: r.site,
      kind: 'total',
      key: '',
      page_views: r.page_views,
      visits: r.visits,
    })),
    ...web.breakdowns.map((r) => ({
      period: r.day,
      site: r.site,
      kind: r.kind,
      key: r.key,
      page_views: r.page_views,
      visits: r.visits,
    })),
  ];
  const metadata = {
    from: data.meta.from,
    to: data.meta.to,
    site: data.meta.site,
    available: web.available,
    reconciled_site_days: web.days.length,
    reconciled_days: reconciledDays,
    truncated: web.truncated,
    note: data.meta.note,
  };
  if (format === 'json') return JSON.stringify({ metadata, data: rows }, null, 2);
  const columns = ['period', 'site', 'kind', 'key', 'page_views', 'visits'];
  return [
    [...columns, 'from', 'to', 'truncated'].join(','),
    ...rows.map((row) =>
      [...columns.map((c) => row[c as keyof typeof row]), metadata.from, metadata.to, web.truncated]
        .map(escapeCsv)
        .join(','),
    ),
  ].join('\n');
}

function nonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export async function handleDashboard(
  request: Request,
  env: DashboardEnv,
  now = Date.now(),
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== '/' && url.pathname !== '/export')
    return new Response(null, { status: 404 });
  if (env.DASHBOARD_ENABLED !== 'true') return new Response(null, { status: 404 });
  if (!env.AGGREGATES) return textResponse(503, 'Dashboard unavailable');
  const denied = await authorize(request, env.DASHBOARD_TOKEN);
  if (denied) return denied;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const headers = baseHeaders();
    headers.set('Allow', 'GET, HEAD');
    return new Response('Method not allowed', { status: 405, headers });
  }
  let options: DashboardOptions;
  try {
    options = parseOptions(url, now);
  } catch (error) {
    if (error instanceof DashboardInputError) return textResponse(400, error.message);
    return textResponse(500, 'Dashboard unavailable');
  }
  let data: DashboardData;
  try {
    data = await loadData(env.AGGREGATES, options);
  } catch {
    return textResponse(500, 'Dashboard unavailable');
  }
  if (url.pathname === '/export') {
    const format = url.searchParams.get('format') ?? 'csv';
    if (format !== 'csv' && format !== 'json') return textResponse(400, 'Invalid export format');
    const dataset = url.searchParams.get('dataset') ?? 'events';
    if (dataset !== 'events' && dataset !== 'web')
      return textResponse(400, 'Invalid export dataset');
    const headers = baseHeaders();
    headers.set(
      'Content-Type',
      format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
    );
    headers.set(
      'Content-Disposition',
      `attachment; filename="layerbench-${dataset === 'web' ? 'web-traffic' : 'analytics'}-${options.from}-to-${options.to}-${options.site}.${format}"`,
    );
    headers.set(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    const body = dataset === 'web' ? exportWeb(data, format) : exportPayload(data, format);
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
  }
  const pageNonce = nonce();
  const headers = baseHeaders();
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'nonce-${pageNonce}'; script-src 'nonce-${pageNonce}'; img-src 'none'; font-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  );
  const body = renderDashboardPage(data, pageNonce);
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
}
