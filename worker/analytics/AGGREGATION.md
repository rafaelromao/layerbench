# Daily product-event aggregates (staging only)

This implements the product-event portion of #276 and starter private reports for #277.
It does not configure Cloudflare Web Analytics or its separate traffic aggregates.

- A separate D1 database must be created by the Cloudflare account operator. Apply
  migrations in this directory and bind it as `AGGREGATES`.
- Use the separate scheduled-only Worker, `wrangler.aggregate.jsonc`; its public URL and preview
  URLs are disabled. Add the provisioned D1 binding and a daily UTC cron to that config after
  staging validation. Never configure the read token on the public ingestion Worker.
- Set `CF_ACCOUNT_ID` and the least-privilege Analytics Engine SQL read token
  `CF_ANALYTICS_TOKEN` as Worker secrets/configuration. Never expose the token in the
  browser, repository or build logs.
- The Worker scheduled handler is inactive unless `AGGREGATION_ENABLED=true`.
  Configure a daily UTC cron only after confirming the account supports the SQL API,
  D1 migration, atomic batch (including the 512 KiB bound json_each payload) and actual query
  response contract, including numeric encoding, on staging.
- Each run replaces seven complete UTC days atomically, including known zero-event days.
  Unknown/invalid/truncated data fails closed, preserving previous results. No raw rows,
  timestamps per event, IPs or visitor/session identifiers are archived.
- Counts are sampling-weighted estimates of accepted events, not unique users or total usage.
  Essential counts include visitors who have not objected; optional events are self-selected. Throttling,
  delivery failures and quotas can cause undercounting; the bounded server-only marker flags
  observed site throttling, not all lost events. Daily row cardinality and
  payload caps protect queries from unexpectedly large responses. The job attempts every day independently and reports failed UTC dates and fixed failure stages at the end;
  No raw provider errors, response bodies or credentials are included. Rerun failed dates within the native retention window. A removed bundled layout may need
  a reviewed historical allowlist before older days can be reconciled.
- Monitor total D1 size and account read/write/query quotas; no automatic deletion is
  configured. Retention remains indefinite within the free-plan limits. On a quota
  incident disable aggregation and ingestion before affecting sharing/auth.
- `reports.sql` contains starter queries for the private D1 console. Never publish raw
  data or a public report endpoint. Check `aggregated_days` for missing dates.

Production remains blocked on end-to-end validation, account provisioning and quota
budget review. The traffic archive, full reports, quota monitors and operator-approved
deployment procedure are not implemented by this change.
