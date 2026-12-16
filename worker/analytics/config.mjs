// Render private Wrangler configs. No network or credentials needed.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function configs(stage, id, mode = 'off', first, backfill) {
  if (
    !['staging', 'production'].includes(stage) ||
    !['off', 'collect', 'daily', 'drain'].includes(mode)
  )
    throw Error('Expected staging|production and off|collect|daily|drain');
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
    throw Error('Expected analytics D1 UUID');
  const daily = mode === 'daily' || mode === 'drain';
  const collect = mode === 'daily' || mode === 'collect';
  const valid = (day) =>
    /^\d{4}-\d\d-\d\d$/.test(day) && new Date(day).toISOString().slice(0, 10) === day;
  if (daily && !valid(first)) throw Error('Expected first complete UTC date');
  if (
    backfill &&
    (!daily ||
      !valid(backfill) ||
      backfill < first ||
      Date.parse(backfill) >= Date.parse(new Date().toISOString().slice(0, 10)) ||
      Date.now() - Date.parse(backfill) >= 81 * 86400000)
  )
    throw Error('Invalid backfill');
  const staging = stage === 'staging';
  const suffix = staging ? '-staging' : '';
  const dataset = staging ? 'layerbench_events_staging_v1' : 'layerbench_events_v1';
  function load(file, binding) {
    const c = JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8'));
    c.name += suffix;
    c.main = resolve(import.meta.dirname, c.main);
    c.preview_urls = false;
    c.observability = { enabled: false };
    c.d1_databases = [
      {
        binding,
        database_name: `layerbench-analytics${suffix}`,
        database_id: id,
        migrations_dir: resolve(import.meta.dirname, 'migrations'),
      },
    ];
    return c;
  }
  const ingest = load('wrangler.jsonc', 'BUDGET');
  ingest.analytics_engine_datasets[0].dataset = dataset;
  if (staging)
    for (const limit of ingest.ratelimits)
      limit.namespace_id = String(Number(limit.namespace_id) + 10);
  ingest.vars.ANALYTICS_ENABLED = String(collect);
  const aggregate = load('wrangler.aggregate.jsonc', 'AGGREGATES');
  aggregate.vars = { AGGREGATION_ENABLED: String(daily), DATASET: dataset };
  if (daily) {
    aggregate.vars.FIRST_COMPLETE_DAY = first;
    if (backfill) aggregate.vars.BACKFILL_DAY = backfill;
    // Eight consecutive minutes: one run for each day (RUNS_PER_NIGHT in aggregate.ts).
    aggregate.triggers.crons = [staging ? '41-48 3 * * *' : '17-24 3 * * *'];
  }
  const dashboard = load('wrangler.dashboard.jsonc', 'AGGREGATES');
  dashboard.vars.DASHBOARD_ENABLED = String(daily);
  return { ingest, aggregate, dashboard };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pair = configs(...process.argv.slice(2));
  const folder = mkdtempSync(resolve(tmpdir(), 'layerbench-analytics-'));
  for (const [name, c] of Object.entries(pair))
    writeFileSync(resolve(folder, `${name}.json`), JSON.stringify(c, null, 2), { mode: 0o600 });
  console.log(folder);
}
