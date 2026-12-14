# Analytics operations: deployment and recovery

**Enabled in production since 2026-12-14.** Read [decision](decision.md), [privacy](privacy.md) and
[event definitions](events.md). This procedure uses GitHub Pages and Cloudflare Free only.
No Web Analytics site, token, DNS change, hosted dashboard, raw export or third-party script.
No deploy secrets in GitHub Actions. The operator runs Wrangler locally from reviewed main.
Reports come from a read-only CLI kept in the operator's private repository
(`layerbench-analytics-cli`); its README has terminal setup, D1 Read permission and export syntax.

## Evidence and gates (2026-12-13 UTC)

| Issues | Verified | Still required |
|---|---|---|
| #270, #271, #282 | Separate local preferences, GPC, prior objections, stale opt-in revision and withdrawal; failure events optional | Legal scope, rights contact, provider review and activation decision |
| #283, #284 | Desktop/mobile Brave on both deployed sites, persistence, storage failures, no unexpected telemetry | Recheck approved copy and active controls before release |
| #272 | Captured path, share and selector canaries in locally intercepted native beacon; rejected | Accept reduced coverage: document/route counts and optional broad referral and DOM readiness buckets only |
| #273, #275 | Typed allowlists, filtered queues, isolated enabled-build Brave checks on both origins, publication deduplication | Full live staging delivery, authenticated share and sign-in smoke |
| #274 | Local Worker tests, D1 reservation cap, separate Wrangler bundles | Remote bindings, rate limits, quota alerts and rollback smoke |
| #276 | Local Wrangler migrations and no-op rerun, weighted SQL fixtures, rollback, partial-response rejection, bounded recovery | Analytics Engine SQL shape, retention, CPU, D1 batch limits and daily reconciliation on staging |
| #277, #304 | Account usage query; private CLI fixtures and a contract check against this schema and `EVENT_TIERS` | Read-only provider report comparison and production smoke after approval |

Wrangler OAuth returned 403 for RUM site listing and Analytics Engine SQL. Empty GraphQL
RUM/Engine groups do not establish absence. Before provisioning, confirm resources and plan
in the dashboard. No dedicated database or analytics Workers appeared in inventory. No
analytics repository variables or secrets were present. No history is claimed before activation.

## Rehearsal without account access

From the repo root with dependencies installed, Node 22.13+ and Brave:

```sh
node --test worker/analytics/config.test.mjs
pnpm --filter @layerbench/web test src/analytics src/server/aggregate.worker src/server/ingestion.worker src/guide/landing.test.ts src/import/policy.test.ts
VITE_ANALYTICS_ENABLED=true VITE_ANALYTICS_ORIGIN=https://layerbench-analytics-staging.rafaelromao.workers.dev VITE_AUTH_ORIGIN=https://layerbench-auth.rafaelromao.workers.dev pnpm --filter @layerbench/web build
BRAVE=/usr/bin/brave node apps/web/scripts/analytics-smoke.mjs
pnpm --filter @layerbench/web build
wr() { WRANGLER_SEND_METRICS=false pnpm dlx wrangler@4.173.1 "$@"; }
cfg=$(node worker/analytics/config.mjs staging 00000000-0000-0000-0000-000000000000 off)
wr deploy --dry-run -c "$cfg/ingest.json"
wr deploy --dry-run -c "$cfg/aggregate.json"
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
   and `id` to its actual UUID. Generate **off** configs; check both `database_id` values.

```sh
cfg=$(node worker/analytics/config.mjs "$stage" "$id" off)
wr d1 migrations list AGGREGATES --remote -c "$cfg/aggregate.json"
wr d1 migrations apply AGGREGATES --remote -c "$cfg/aggregate.json"
wr deploy -c "$cfg/aggregate.json"
wr deploy -c "$cfg/ingest.json"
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
   `landing_opened` with `{}`. Verify other origins 404, GPC 403, invalid fields 400,
   oversized 413, exhausted test source 429. Inspect the account's private Analytics Engine
   SQL results: group by blob1/2/3, weight by `SUM(_sample_interval)`, compare with accepted
   fixtures. Require HTTP 200, numeric `rows` matching `data.length`, no truncation or
   unexpected dimensions. A mismatch blocks scheduling. Confirm rate-limit behavior and
   total request cost including OPTIONS. Verify no event, IP or URL logging.
6. Use a fully monitored UTC date for `first` (`YYYY-MM-DD`). Send fixtures on that date.
   Render `daily` and deploy `aggregate.json` only. The staging cron is 03:41 UTC, production
   03:17 UTC. Verify the next day in D1, rerun reconciliation via the next schedule, compare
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

## Monitoring, retention and rollback

Run `node worker/analytics/monitor.mjs` with `CF_ACCOUNT_ID` and a local Account Analytics
Read `CF_ANALYTICS_TOKEN` from a secret manager. Seven UTC days including today; exit 1 on
API failure, 2 on unknown groups, any Worker errors or ≥50% consumption. Adaptive GraphQL
groups are indicative. Dec 7–13 snapshot: 33–399 requests/day, no reported errors; two D1
groups, maximum 1,763 reads and 426 writes. Five missing groups remain unknown. Check daily
against account billing/usage, Worker CPU and cron status, dataset usage, D1 size and missing
dates. Configure available Free notifications, otherwise assign manual checks before launch.

- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/): 100k requests/day
  account-wide. Include failed requests and preflights. Rejects still consume requests.
  Stop on abnormal growth or 50k requests; disable the collector's workers.dev route under
  attack. Location limits and forgeable Origin cannot protect the shared quota by themselves.
- [Analytics Engine](https://developers.cloudflare.com/analytics/analytics-engine/limits/):
  100k points/day, 10k queries/day, 250 points/invocation. Per environment ≤39,962 points
  per UTC reservation day, 20 per invocation, ≤8 SQL queries/run. Treat UTC rollover and
  delayed writes conservatively. No simultaneous staging load. Three months source retention.
- [D1](https://developers.cloudflare.com/d1/platform/limits/): 5M reads and 100k writes/day,
  500 MB/database, 5 GB/account, ten databases. ≤2,000 reservations and about 40,008 daily
  reconciliation row writes at maximum cardinality. Confirm billed counts including indexes.
  A 366-day CLI report can scan two ranges of up to 915k rows each. Prefer short reports;
  inspect billed reads before repeating. Stop at 50% of daily budgets or earlier on spikes.
  At 200 rows/day × 256 bytes estimate ~19 MB/year; 2,500/day ~234 MB/year. Measure actual
  growth monthly. At 350 MB or under six months runway, verify private exports and obtain
  operator approval for compaction or archival. No automatic deletion or paid upgrade.
- The scheduled job retries the last seven complete days. Check `refreshed_at` and throttle
  markers. For an older gap pass one additional date after `"$first"` to the daily config
  command (previous 80 days only). Deploy scheduler, confirm recovery, then redeploy without
  that date. Never infer zero for missing or expired source days. Never sum users or average
  percentiles. Preserve historical catalog validation when removing bundled IDs.
- **Stop:** render `off` for the correct stage and UUID, deploy ingestion first, then scheduler
  to clear cron. `drain` retains scheduling with ingestion off. Disable both site flags and
  republish. Verify no POST accepted from old tabs and no new browser traffic. Revert via a
  reviewed PR or deploy last known good disabled code; preserve aggregates and migrations.
  Record gap dates. Re-enable only after renewed approval. Auth and shares take priority.
