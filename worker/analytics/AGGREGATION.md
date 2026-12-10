# Daily product-event aggregates (staging only)

This implements the product-event portion of #276 and starter private reports for #277.
It does not configure Cloudflare Web Analytics or its separate traffic aggregates.

- A separate D1 database must be created by the Cloudflare account operator. Apply
  migrations in this directory and bind it as `AGGREGATES`.
- Set `CF_ACCOUNT_ID` and the least-privilege Analytics Engine SQL read token
  `CF_ANALYTICS_TOKEN` as Worker secrets/configuration. Never expose the token in the
  browser, repository or build logs.
- The Worker scheduled handler is inactive unless `AGGREGATION_ENABLED=true`.
  Configure a daily UTC cron only after confirming the account supports the SQL API,
  D1 migration, atomic batch and actual query response contract on staging.
- Each run replaces seven complete UTC days atomically, including known zero-event days.
  Unknown/invalid/truncated data fails closed, preserving previous results. No raw rows,
  timestamps per event, IPs or visitor/session identifiers are archived.
- Counts are sampling-weighted estimates, not unique users. Daily row cardinality and
  payload caps protect queries from unexpectedly large responses. The job aborts on
  error; rerun within the native retention window. A removed bundled layout may need
  a reviewed historical allowlist before older days can be reconciled.
- Monitor total D1 size and account read/write/query quotas; no automatic deletion is
  configured. Retention remains indefinite within the free-plan limits. On a quota
  incident disable aggregation and ingestion before affecting sharing/auth.
- `reports.sql` contains starter queries for the private D1 console. Never publish raw
  data or a public report endpoint. Check `aggregated_days` for missing dates.

Production remains blocked on end-to-end validation, account provisioning and quota
budget review. The traffic archive, full reports, quota monitors and operator-approved
deployment procedure are not implemented by this change.
