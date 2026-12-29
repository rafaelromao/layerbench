# Analytics Operations: Deployment and Recovery

**Enabled in production since 2026-12-14.** Read [decision](decision.md), [privacy](privacy.md) and
[event definitions](events.md). This procedure uses GitHub Pages and Cloudflare Free only.
Cloudflare Web Analytics runs on both sites with its public site tokens
in repository variables (`VITE_WEB_ANALYTICS_TOKEN`, `LANDING_WEB_ANALYTICS_TOKEN`). No DNS change,
raw export or other third-party script. No deploy secrets in GitHub Actions. The operator runs
Wrangler locally from reviewed main. Reports come from a read-only CLI kept in the operator's
private repository (`layerbench-analytics-cli`); its README has terminal setup, D1 Read permission
and export syntax. A private dashboard Worker (`layerbench-analytics-dashboard`) serves the same
daily aggregates behind a strong token; it is not a public report endpoint and writes nothing.

## Current production evidence (2026-12-17 UTC)

The [operator decision and production check](https://github.com/rafaelromao/layerbench/issues/277#issuecomment-7820216590) record deployment of essential counts
and Cloudflare page views without an essential switch, including under GPC on both sites.
Optional events remain opt-in (notice revision 3) and stay off under GPC. The live collector
returned 204 for an essential batch and 403 for optional and mixed batches under GPC. This
documents technical validation and operator acceptance, not independent legal review.

## Historical evidence (2026-12-16 UTC)

The preference and beacon entries below describe the superseded opt-out policy. They are retained
as historical evidence, not current behavior.

| Area | Verified |
|---|---|
| Preferences | Tests; opt-out and GPC on both live sites |
| Web Analytics | Built app and published landing page in Brave (intercepted): beacon under the essential switch; withdrawal and GPC block reports |
| Collector | Staging request battery and kill switch; production traffic accepted |
| Rate limit | Approximate: of four requests past the limit, two were refused |
| Daily totals | Production reconciliation; staging failure, recovery and backfill drills |
| Reports | All five example commands on production; `overview` with a D1 Read token |
| Dashboard | Unit/jsdom tests, dry-run config, and a local Brave harness; the hosted Worker was deployed later that day |
| Quotas | `monitor.mjs`: within limits, apart from the job's known failures on 2026-12-14 (#313) |
| CPU | Under 10 ms on the collector; the daily job does one day a run |

Not verified: a rollback in production, CPU for a day with thousands of distinct rows, and storage
growth (estimated only). No history exists before 2026-12-15. The private reporting tool is
`layerbench-analytics-cli`.

## Rehearsal without account access

From the repo root with dependencies installed, Node 22.13+ and Brave:

```sh
node --test worker/analytics/config.test.mjs
pnpm --filter @layerbench/web test src/analytics src/contract src/guide/landing.test.ts src/import/policy.test.ts
pnpm --filter @layerbench/worker test server/aggregate.worker server/ingestion.worker server/dashboard.worker server/dashboard-page server/budget
VITE_ANALYTICS_ENABLED=true VITE_ANALYTICS_ORIGIN=https://layerbench-analytics-staging.rafaelromao.workers.dev VITE_AUTH_ORIGIN=https://layerbench-auth.rafaelromao.workers.dev pnpm --filter @layerbench/web build
# Omit VITE_WEB_ANALYTICS_TOKEN to exercise a build without the beacon, as forks do.
BRAVE=/usr/bin/brave node apps/web/scripts/analytics-smoke.mjs
pnpm --filter @layerbench/web build
wr() { WRANGLER_SEND_METRICS=false pnpm dlx wrangler@4.173.1 "$@"; }
cfg=$(node worker/analytics/config.mjs staging 00000000-0000-0000-0000-000000000000 off)
wr deploy --dry-run -c "$cfg/ingest.json"
wr deploy --dry-run -c "$cfg/aggregate.json"
wr deploy --dry-run -c "$cfg/dashboard.json"
wr d1 migrations apply AGGREGATES --local --persist-to "$cfg/state" -c "$cfg/aggregate.json"
```

The browser rehearsal intercepts requests locally. Never publish its build. Generated configs
live in a private temporary directory, use absolute paths and contain no tokens.

## Provisioning — only after operator approval

1. Confirm Wrangler account with `wr whoami` privately. Use interactive operator OAuth or
   narrowly scoped Workers Scripts Edit and D1 Edit for deployment only. Check `wr d1 list`
   and Workers & Pages for name conflicts. Reserve rate namespaces 21621–21623 for staging,
   21611–21613 for production. Stop on collision, unknown ownership, missing Free entitlement
   or any billing prompt. Never point a binding at shares or auth.
2. For staging only, if absent, run `wr d1 create layerbench-analytics-staging`. Match name
   and UUID in the dashboard before proceeding. Use the function `wr` above. Set `stage=staging`
   and `id` to its actual UUID. Generate **off** configs; check all three `database_id` values.

```sh
cfg=$(node worker/analytics/config.mjs "$stage" "$id" off)
wr d1 migrations list AGGREGATES --remote -c "$cfg/aggregate.json"
wr d1 migrations apply AGGREGATES --remote -c "$cfg/aggregate.json"
wr deploy -c "$cfg/aggregate.json"
wr deploy -c "$cfg/ingest.json"
wr deploy -c "$cfg/dashboard.json"
wr secret put CF_ACCOUNT_ID -c "$cfg/aggregate.json"
wr secret put CF_ANALYTICS_TOKEN -c "$cfg/aggregate.json"
```

3. Enter values only through secure prompts. Create a dedicated **Account → Account Analytics
   → Read** token scoped to this account for the scheduled Worker. This permission is broader
   than one dataset. Use separate expiring credentials for local monitoring and D1 Read for
   reporting. Never put credentials in Vite variables, shell history, logs, issue comments or
   PRs. Rotate by replacing the Worker secret, verifying a successful run, then revoking the
   old token. Revoke immediately on suspected exposure.
4. Verify disabled POST returns 503 with a valid Origin. For the approved synthetic staging
   window only, render `collect` instead of `off` and deploy just `ingest.json`. Keep both
   Pages builds off. Use only synthetic data. The dataset `layerbench_events_staging_v1` is
   bound by Wrangler and may appear only after a write.

```sh
cfg=$(node worker/analytics/config.mjs staging "$id" collect)
wr deploy -c "$cfg/ingest.json"
curl -i -H 'Origin: https://layerbench.github.io' -H 'Content-Type: text/plain' \
  --data '{"version":1,"events":[{"name":"app_opened","dimensions":{"route":"library"}}]}' \
  https://layerbench-analytics-staging.rafaelromao.workers.dev/api/analytics
```

5. Expect 204. Repeat with the landing Origin `https://rafaelromao.github.io` and
   `landing_opened` with `{}`. Verify other origins 404, optional events under GPC 403,
   essential events under GPC 204, invalid fields 400,
   oversized 413, exhausted test source 429. Inspect the account's private Analytics Engine
   SQL results: group by blob1/2/3, weight by `SUM(_sample_interval)`, compare with accepted
   fixtures. Require HTTP 200, numeric `rows` matching `data.length`, no truncation or
   unexpected dimensions. A mismatch blocks scheduling. Confirm rate-limit behavior and
   total request cost including OPTIONS. Verify no event, IP or URL logging.
6. Use a fully monitored UTC date for `first` (`YYYY-MM-DD`). Send fixtures on that date.
   Render `daily` and deploy `aggregate.json` only. The staging cron runs 03:41–03:48 UTC, production
   03:17–03:24 UTC, one day a run. Verify the next day in D1, rerun reconciliation via the next schedule, compare
   counts and check missing dates in `worker/analytics/reports.sql`. Test controlled SQL
   unavailability on staging, restoration, unchanged prior totals, backfill and rollback.
   Verify CPU including validation and D1 work within 10 ms. Stop staging before production.

```sh
cfg=$(node worker/analytics/config.mjs "$stage" "$id" daily "$first")
wr deploy -c "$cfg/aggregate.json"
```

## Production — separate explicit approval

Record owner, legal decision, notice revision, staging comparison, alert owner and rollback
contact. After approval only, repeat setup with `stage=production`, a distinct
`layerbench-analytics` D1 UUID and `layerbench_events_v1`. Deploy collector, then set repository
variable `VITE_ANALYTICS_ORIGIN=https://layerbench-analytics.rafaelromao.workers.dev`.
Enable `VITE_ANALYTICS_ENABLED=true` for app and `LANDING_ANALYTICS_ENABLED=true` for landing
independently. Dispatch `site.yml` on main with `force_republish=true` and `pages.yml` on main.
Check both CSPs, pre-consent traffic, withdrawal, GPC, SPA navigation, generated pages,
sign-in, shares and offline behavior in Brave. Stop immediately on a privacy or quota failure.
Use the first full UTC day after both sites pass for the schedule. Record site outages and
partial activation dates privately; one successful SQL response cannot establish site uptime.

## Private dashboard Worker

The read-only dashboard is a separate Worker (`wrangler.dashboard.jsonc`) bound to the same
`AGGREGATES` D1 database. It renders daily aggregates, breakdowns, missing days, throttle markers
and budget usage, and exports CSV/JSON. It never collects events, writes D1 or serves a public
report endpoint. Its switch is `DASHBOARD_ENABLED`; its credential is the Worker secret
`DASHBOARD_TOKEN` (at least 32 characters). Never put the token in config, repository files,
shell history, logs, issue comments or a URL query.

In staging (synthetic data only), then production after the same explicit approval as the rest
of analytics:

```sh
cfg=$(node worker/analytics/config.mjs "$stage" "$id" off)
wr deploy -c "$cfg/dashboard.json"
wr secret put DASHBOARD_TOKEN -c "$cfg/dashboard.json"
cfg=$(node worker/analytics/config.mjs "$stage" "$id" daily "$first")
wr deploy -c "$cfg/dashboard.json"
```

Generate the token in a password manager or with `openssl rand -base64 32` and type it at the
hidden prompt. The disabled config returns 404. In the enabled config, an unauthenticated request
returns 401 with a Basic challenge; open the Worker URL in a browser and enter any username (for
example `operator`) with the token as the password, or use an `Authorization: Bearer` header from
a private client. Verify: wrong or missing credentials fail; the CSP allows only the response's
nonce scripts/styles and no network connections; pages load no external resources; range, site
and tabs work; CSV/JSON exports download; missing, throttled and truncated data are flagged; and
nothing writes to D1. Rotate by replacing the secret, verifying the new token works and the old
one fails, then revoking the old value. Optional Cloudflare Zero Trust Access in front of the
Worker adds another layer if the account already uses it; the Worker token remains required.

Select a metric, feature, layout, route or source to change the daily chart. **Biggest changes**
ranks gains and losses by absolute difference. A percentage compares the last
seven days with the preceding seven (equal shorter windows for ranges under 14 days). Missing,
throttled or partial days suppress comparisons for affected windows. If detail rows are truncated,
use the overall trend or shorten the range. **All events** searches dimensions locally. Exports
use the selected date range and site, independent of that search.

To disable the dashboard, render `off`, deploy `dashboard.json`, and verify 404. A compromised
token should trigger that stop first, then rotation. Dashboard requests consume the shared
Workers Free quota and D1 reads; prefer short ranges and check the account usage after use.

## Page views in the dashboards

The daily aggregation job also copies Cloudflare Web Analytics page views into the same D1
database, so one place shows both product events and traffic: `web_traffic` (daily totals,
countries, first path segments, referring hosts and device types; counts only, no visitor
identifiers) and `web_traffic_days` (the site-days reconciled; a day without a row is unknown,
not zero). The job reuses the Account Analytics Read token it already holds (`CF_ANALYTICS_TOKEN`)
to call the account's GraphQL API, so no new secret exists. It asks for one complete UTC day of
one site per query, fails closed on errors, truncation or odd values, and never replaces a day
with a partial answer. Paths keep only their first segment, so share, snapshot and layout
identifiers never leave Cloudflare.

Each site has a Web Analytics `siteTag`. It differs from the public token in the page's beacon
snippet, and a wrong tag returns no rows without an error. List them from the API with the read
token typed at a hidden prompt, and match each to its host (`layerbench.github.io` is the app,
`rafaelromao.github.io` the landing page):

```sh
read -rsp 'Analytics read token: ' CF_ANALYTICS_TOKEN; echo
curl -s https://api.cloudflare.com/client/v4/graphql -H "Authorization: Bearer $CF_ANALYTICS_TOKEN" \
  -H 'Content-Type: application/json' --data "$(jq -n --arg a "$CF_ACCOUNT_ID" --arg s "$(date -u -d '-6 days' +%F)" \
  '{query:"query($a:String!,$s:Date!){viewer{accounts(filter:{accountTag:$a}){rumPageloadEventsAdaptiveGroups(limit:20,filter:{date_geq:$s}){count dimensions{siteTag requestHost}}}}}",variables:{a:$a,s:$s}}')"
unset CF_ANALYTICS_TOKEN
```

Apply the new migration before deploying, then render the aggregation config with the tags and
the first complete UTC day that has page views (the day after the beacon went live). The tags
stay out of the repository, like the database id. The cron grows from eight to sixteen minutes:
the first eight reconcile events, one day each, and the next eight page views, one day each, so
each run stays inside the Free 10 ms CPU limit.

```sh
wr d1 migrations apply AGGREGATES --remote -c "$cfg/aggregate.json"   # 0003_web_traffic.sql
export WEB_ANALYTICS_FIRST_DAY=2026-12-17 WEB_ANALYTICS_APP_TAG=<app siteTag> WEB_ANALYTICS_LANDING_TAG=<landing siteTag>
cfg=$(node worker/analytics/config.mjs "$stage" "$id" daily "$first")
wr deploy -c "$cfg/aggregate.json"
```

Verify on staging first: the nightly runs write `web_traffic` rows for each configured site and
day on or after the first day; a day with no visits stores a zero total; a wrong tag or token
fails the run with only a fixed stage name; the dashboards' **Web traffic** tab shows the days,
and an unreconciled day is hatched, not zero. Unset the three variables and render again to stop
the import: the cron returns to eight minutes and existing rows stay. Page views come from
browsers that run Cloudflare's script and do not block it; optional withdrawal and Global Privacy
Control do not stop page views. They are estimates and will not match product event counts.

## Monitoring, retention and rollback

Run `node worker/analytics/monitor.mjs` with `CF_ACCOUNT_ID` and a local Account Analytics
Read `CF_ANALYTICS_TOKEN` from a secret manager. Seven UTC days including today; exit 1 on
API failure, 2 on unknown groups, any Worker errors or ≥50% consumption. Adaptive GraphQL
groups are indicative. Dec 7–13 snapshot: 33–399 requests/day, no reported errors; two D1
groups, maximum 1,763 reads and 426 writes. Five missing groups remain unknown. Also check
account billing/usage, Worker CPU and cron status, dataset usage and D1 size.

### Weekly check

The routine is a weekly check, every Monday: the monitor's seven days cover exactly the days since
the last one. The operator runs it, or an automation does it read-only, and nothing is changed
without approval.

1. Run `monitor.mjs` as above. Exit 0 is fine; 1 means the usage API failed; 2 means a day needs
   review or has no data. Two days of the first week are flagged and leave the window on
   2026-12-21: 2026-12-12 has no data, and 2026-12-14 has 31 errors, fixed in #313.
2. Daily totals: `SELECT day, refreshed_at FROM aggregated_days ORDER BY day DESC LIMIT 7`. Every
   day up to yesterday (UTC) is listed, with none missing since 2026-12-15, and every row was
   refreshed in the small hours (UTC) today, because the job redoes the last seven complete days
   each night. A missing or stale day means the job failed for it: restore it with a backfill
   (`BACKFILL_DAY`, see [AGGREGATION.md](../../worker/analytics/AGGREGATION.md)).
3. Page views: `SELECT day, site FROM web_traffic_days ORDER BY day DESC LIMIT 14` lists the app
   and the landing page for every day from 2026-12-17 to yesterday (UTC). A missing site-day is
   unknown in the dashboards, never zero.

- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/): 100k requests/day
  account-wide. Include failed requests and preflights. Rejects still consume requests.
  Stop on abnormal growth or 50k requests; disable the collector's workers.dev route under
  attack. Location limits and forgeable Origin cannot protect the shared quota by themselves.
- [Analytics Engine](https://developers.cloudflare.com/analytics/analytics-engine/limits/):
  100k points/day, 10k queries/day, 250 points/invocation. Per environment ≤39,962 points
  per UTC reservation day, 20 per invocation, ≤8 SQL queries a night. Treat UTC rollover and
  delayed writes conservatively. No simultaneous staging load. Three months source retention.
- [D1](https://developers.cloudflare.com/d1/platform/limits/): 5M reads and 100k writes/day,
  500 MB/database, 5 GB/account, ten databases. ≤2,000 reservations and about 40,008 daily
  reconciliation row writes at maximum cardinality. Confirm billed counts including indexes.
  A 366-day CLI report can scan two ranges of up to 915k rows each. Prefer short reports;
  inspect billed reads before repeating. Stop at 50% of daily budgets or earlier on spikes.
  At 200 rows/day × 256 bytes estimate ~19 MB/year; 2,500/day ~234 MB/year. Measure actual
  growth monthly. At 350 MB or under six months runway, verify private exports and obtain
  operator approval for compaction or archival. No automatic deletion or paid upgrade.
- The scheduled job retries the last seven complete days, one a run over eight minutes. Check `refreshed_at` and throttle
  markers. For an older gap pass one additional date after `"$first"` to the daily config
  command (previous 80 days only). Deploy scheduler, confirm recovery, then redeploy without
  that date. Never infer zero for missing or expired source days. Never sum users or average
  percentiles. Preserve historical catalog validation when removing bundled IDs.
- **Stop:** render `off` for the correct stage and UUID, deploy ingestion first, then scheduler
  to clear cron, and deploy `dashboard.json` to return 404. `drain` retains scheduling with
  ingestion off. Disable both site flags and republish. Verify no POST accepted from old tabs and no new browser traffic. Revert via a
  reviewed PR or deploy last known good disabled code; preserve aggregates and migrations.
  Record gap dates. Re-enable only after renewed approval. Auth and shares take priority.
