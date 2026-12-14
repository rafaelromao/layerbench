#!/usr/bin/env -S node --experimental-strip-types
import { pathToFileURL } from 'node:url';

const day = 86400000;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const reports = {
  overview: [],
  growth: [],
  export: [],
  layouts: ['layout_opened'],
  features: ['feature_opened', 'landing_cta_clicked'],
  languages: ['analysis_completed', 'corpus_selected'],
  corpora: ['corpus_selected'],
  shares: ['share_created', 'share_opened'],
  transfers: ['layout_imported', 'layout_exported'],
  performance: ['analysis_completed', 'page_loaded'],
  acquisition: ['page_loaded'],
  reliability: ['operation_failed', 'ingestion_throttled'],
};
type Report = keyof typeof reports;

/**
 * The consent tier a stored event was collected under. It mirrors `EVENT_TIERS` in
 * apps/web/src/analytics/events.ts, which this Node script cannot import; a test keeps them equal.
 */
export function tierOf(event: string): 'essential' | 'optional' | 'diagnostic' {
  if (event === 'ingestion_throttled') return 'diagnostic';
  return ['app_opened', 'feature_opened', 'landing_opened'].includes(event)
    ? 'essential'
    : 'optional';
}
const help = `layerbench-analytics ${Object.keys(reports).join('|')}
  [--last 30d | --from YYYY-MM-DD --to YYYY-MM-DD] [--site app|landing|both]
  [--monthly] [--format table|json|csv]
Inclusive UTC dates, maximum 366 days. Default: last 30 complete days (growth: 365).
Export writes CSV to stdout. Weighted event estimates, NOT visitors. Geography unavailable.
Requires CF_ACCOUNT_ID, CF_ANALYTICS_DATABASE_ID and CF_D1_READ_TOKEN.`;

function utc(value: string) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || date(ms) !== value) throw Error('Invalid UTC date');
  return ms;
}

export function options([name, ...args]: string[], now = Date.now()) {
  if (!Object.hasOwn(reports, name)) throw Error('Unknown report. Use --help');
  const flags = new Map<string, string>();
  while (args.length) {
    const flag = args.shift()!;
    if (
      !['--last', '--from', '--to', '--monthly', '--format', '--site'].includes(flag) ||
      flags.has(flag)
    )
      throw Error('Invalid or repeated flag');
    const value = flag === '--monthly' ? 'true' : args.shift();
    if (!value || value.startsWith('--')) throw Error('Missing flag value');
    flags.set(flag, value);
  }
  const site = flags.get('--site') ?? 'both';
  const format = flags.get('--format') ?? (name === 'export' ? 'csv' : 'table');
  const today = utc(date(now));
  const last = flags.get('--last') ?? (name === 'growth' ? '365d' : '30d');
  if (
    !/^[1-9]\d{0,2}d$/.test(last) ||
    !['both', 'app', 'landing'].includes(site) ||
    !['csv', 'table', 'json'].includes(format) ||
    flags.has('--from') !== flags.has('--to') ||
    (flags.has('--last') && flags.has('--from'))
  )
    throw Error('Invalid report options');
  const end = flags.has('--to') ? utc(flags.get('--to')!) : today - day;
  const start = flags.has('--from')
    ? utc(flags.get('--from')!)
    : end - (parseInt(last, 10) - 1) * day;
  if (start > end || end > today || end - start >= 366 * day)
    throw Error('Invalid date range (maximum 366 days)');
  return {
    name: name as Report,
    site,
    format,
    start,
    end,
    today,
    monthly: flags.has('--monthly') || name === 'growth',
  };
}
type Options = ReturnType<typeof options>;
type Row = Record<string, string | number>;
const limit = 2500;
export function queries(o: Options) {
  const params = [date(o.start), date(o.end)];
  const events = reports[o.name];
  const period = o.monthly ? 'substr(day,1,7)' : o.name === 'export' ? 'day' : "'range'";
  const detail = ['overview', 'growth'].includes(o.name)
    ? "''"
    : o.name === 'layouts'
      ? "coalesce(nullif(json_extract(dimensions,'$.publicId'),''),json_extract(dimensions,'$.layoutType'))"
      : o.name === 'acquisition'
        ? "json_extract(dimensions,'$.source')"
        : 'dimensions';
  const site = o.site === 'both' ? '' : ' AND site = ?';
  const filter = events.length
    ? ` AND event IN (${events.map(() => '?').join(',')})`
    : " AND event <> 'ingestion_throttled'";
  const scoped = o.site === 'both' ? params : [...params, o.site];
  return [
    { sql: 'SELECT day FROM aggregated_days WHERE day BETWEEN ? AND ? ORDER BY day', params },
    {
      sql: `SELECT DISTINCT day,site FROM daily_events WHERE day BETWEEN ? AND ?${site} AND event='ingestion_throttled'`,
      params: scoped,
    },
    {
      sql: `SELECT ${period} AS period,site,event,${detail} AS detail,SUM(estimated_count) AS estimated_events
      FROM daily_events WHERE day BETWEEN ? AND ?${site}${filter}
      GROUP BY 1,2,3,4 ORDER BY 1,2,5 DESC,3,4 LIMIT ${limit + 1}`,
      params: [...scoped, ...events],
    },
  ];
}

export async function readD1(env: NodeJS.ProcessEnv, request = fetch) {
  const { CF_ACCOUNT_ID: account, CF_ANALYTICS_DATABASE_ID: id, CF_D1_READ_TOKEN: token } = env;
  if (
    !account ||
    !/^[a-f0-9]{32}$/i.test(account) ||
    !id ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
    !token
  )
    throw Error('Missing or invalid D1 configuration. Use --help');
  return async (q: ReturnType<typeof queries>[number]): Promise<Row[]> => {
    try {
      const response = await request(
        `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/query`,
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(q),
        },
      );
      if (response.status !== 200 || response.headers.has('Content-Range')) throw Error();
      const body = (await response.json()) as {
        success: boolean;
        result: { success: boolean; results: Row[] }[];
      };
      const first = body.result[0];
      if (!body.success || !first.success || !Array.isArray(first.results)) throw Error();
      return first.results;
    } catch {
      throw Error('D1 read failed. Check read permission, database, migration, network and quota.');
    }
  };
}
const csv = (value: unknown) => {
  const s = String(value);
  return `"${/^\s*[=+@-]/.test(s) ? "'" : ''}${s.replaceAll('"', '""')}"`;
};
export async function report(o: Options, read: Awaited<ReturnType<typeof readD1>>) {
  const [days, throttled, rows] = await Promise.all(queries(o).map(read));
  if (rows.length > limit) throw Error(`Report exceeds ${limit} rows. Split the date range.`);
  const done = new Set(days.map((r) => r.day));
  const missing: string[] = [];
  for (let d = o.start; d <= o.end; d += day) if (!done.has(date(d))) missing.push(date(d));
  const metadata = {
    from: date(o.start),
    to: date(o.end),
    site: o.site,
    missing,
    throttled,
    partial:
      o.end === o.today ||
      missing.length > 0 ||
      throttled.length > 0 ||
      (o.monthly && (!date(o.start).endsWith('-01') || !date(o.end + day).endsWith('-01'))),
    note: 'Sampling-weighted accepted events, not visitors. Optional events are opt-in. Months cover selected days only. Missing days are unknown, not zero. No geography or unique counts.',
  };
  const data = rows.map(({ period, site, event, detail, estimated_events }) => ({
    period,
    site,
    event,
    detail,
    estimated_events,
    tier: tierOf(String(event)),
  }));
  if (o.format === 'json') return JSON.stringify({ metadata, data }, null, 2);
  if (o.format === 'csv') {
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
    ];
    const lines = (data.length ? data : [null]).map((row) =>
      [
        ...(row ? Object.values(row) : Array(6).fill('')),
        metadata.from,
        metadata.to,
        metadata.partial,
        missing.join(';'),
        throttled.map((t) => `${t.site}:${t.day}`).join(';'),
      ]
        .map(csv)
        .join(','),
    );
    return [columns.join(','), ...lines].join('\n');
  }
  const table = [
    ['Period', 'Site', 'Event', 'Detail', 'Estimate', 'Tier'],
    ...data.map((row) => Object.values(row).map(String)),
  ];
  const widths = table[0].map((_, i) => Math.max(...table.map((row) => row[i].length)));
  return [
    `UTC ${metadata.from} through ${metadata.to} (${o.site})${metadata.partial ? ' PARTIAL' : ''}`,
    metadata.note,
    `Missing: ${missing.join(', ') || 'none'}; throttle signals: ${throttled.map((r) => `${r.site}:${r.day}`).join(', ') || 'none'}`,
    ...table.map((row) => row.map((s, i) => s.padEnd(widths[i])).join('  ')),
    ...(data.length ? [] : ['No matching events.']),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--help')) console.log(help);
    else console.log(await report(options(args), await readD1(process.env)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Report failed');
    process.exitCode = 1;
  }
}
