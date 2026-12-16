# Daily product-event aggregates

First-party document, acquisition and timing buckets share the weighted event schema. Native
Web Analytics is excluded by the [payload audit](../../docs/analytics/decision.md).

- A separate D1 database must be created by the Cloudflare account operator. Apply
  migrations in this directory and bind it as `AGGREGATES`.
- Use the separate scheduled-only Worker, `wrangler.aggregate.jsonc`; its public URL and preview
  URLs are disabled. Add the provisioned D1 binding and a daily UTC cron to that config after
  staging validation. Never configure the read token on the public ingestion Worker.
- The private dashboard Worker (`wrangler.dashboard.jsonc`, `dashboard-worker.ts`) reads the same
  `AGGREGATES` database behind a strong `DASHBOARD_TOKEN` Worker secret and is disabled unless
  `DASHBOARD_ENABLED=true`. It never writes. Its `workers.dev` URL returns 404 when disabled, 401
  without valid Basic or Bearer credentials, and 400/500 with generic messages on bad input or
  query failure. HTML responses use a per-response nonce CSP, `no-store`, no external resources
  and inline script data escaped for HTML. Detail rows and exports are capped at 2,500 rows and
  flagged when truncated; totals remain exact. Cloudflare Zero Trust Access is optional extra
  protection, not required by the Worker.
- Set `CF_ACCOUNT_ID` and the least-privilege Analytics Engine SQL read token
  `CF_ANALYTICS_TOKEN` as Worker secrets/configuration. Never expose the token in the
  browser, repository or build logs.
- The Worker scheduled handler is inactive unless `AGGREGATION_ENABLED=true`.
  Configure a daily UTC cron only after confirming the account supports the SQL API,
   D1 migration, atomic batch (including the 1 MiB bound json_each payload) and actual query
  response contract, including numeric encoding, on staging.
- `FIRST_COMPLETE_DAY` is the first fully monitored UTC day; never reconcile before it.
  `BACKFILL_DAY` adds one specific complete day within the last 80 days; clear it after recovery.
  Each night replaces up to seven recent complete UTC days atomically per day, including known zero-event days.
  Unknown/invalid/truncated data fails closed, preserving previous results. No raw rows,
  timestamps per event, IPs or visitor/session identifiers are archived.
- Counts are sampling-weighted estimates of accepted events, not unique users or total usage.
  Essential counts include visitors who have not objected; optional events are self-selected. Throttling,
  delivery failures and quotas can cause undercounting; the bounded server-only marker flags
  observed site throttling, not all lost events. Daily row cardinality and
  payload caps protect queries from unexpectedly large responses. The job attempts every day independently and reports failed UTC dates and fixed failure stages at the end;
  No raw provider errors, response bodies or credentials are included. Rerun failed dates within the native retention window. A removed bundled layout may need
  a reviewed historical allowlist before older days can be reconciled.
- Web traffic (`web-traffic.ts`, migration `0003_web_traffic.sql`) copies Cloudflare Web Analytics
  page views into `web_traffic` and `web_traffic_days` with the same `CF_ANALYTICS_TOKEN`,
  through the account's GraphQL API, one complete UTC day and site per query. It runs only when
  `WEB_ANALYTICS_FIRST_DAY` and a site tag (`WEB_ANALYTICS_APP_TAG`, `WEB_ANALYTICS_LANDING_TAG`) are
  set, on the eight cron minutes after the event runs (sixteen in all). Keys are bounded and
  normalized: ISO country, first path segment, referring host, device type; a long tail folds into
  one `(other)` row and the total stays whole. Sampling weights apply. A GraphQL error, an extra
  account, a group at its fetch limit or an odd count rejects the whole site-day and keeps the
  previous one. A zero-view day is stored as a zero total.
- Monitor total D1 size and account read/write/query quotas; no automatic deletion is
  configured. Retention remains indefinite within the free-plan limits. On a quota
  incident disable aggregation and ingestion before affecting sharing/auth.
- `reports.sql` contains starter queries for the private D1 console. Never publish raw
  data or a public report endpoint. Check `aggregated_days` for missing dates.

The cron fires on eight consecutive minutes and each run reconciles one day: the seven recent ones
and the backfill day. All of them in one run took 14–22 ms of CPU on staging, over the 10 ms a Free
cron run is allowed. A failed run leaves the other days' runs unaffected. At most 2,500 dimensions
per day and eight days a night: at most 40,008 replacement row writes at steady state plus ingestion. Reconcile through a single scheduled job; never run
overlapping backfills. A failure leaves a prior good reconciliation available. Monitor
`refreshed_at` as well as missing days: an old result may be stale. No event archive.
Production requires provider staging evidence and operator approval.
