# Product analytics collector (disabled by default)

Separate Worker; no modification to authentication/sharing. The dataset is
`layerbench_events_v1`. Each point contains index `site:event`, blob1 site, blob2 event,
blob3 canonical JSON dimensions. Use `SUM(_sample_interval)` rather than raw count.
Bundled IDs are checked against the current source catalog. Community IDs are omitted until an
independently verified public community catalog can be supported by the collector.

The Cloudflare rate limit bindings are location-local approximations. The dedicated analytics
D1 binding `BUDGET` reserves one slot atomically per accepted batch or marker per UTC site/day.
The thousandth slot signals exhaustion. At most 2 × (999 × 20 + 1) = 39,962 data points/day,
2,000 counter writes. An unavailable budget fails closed. Denials still consume reads.
The endpoint is public: Origin is forgeable, and even rejected requests consume Workers quota.
The shared rafaelromao.github.io origin hosts other projects; attribution to the landing page is
not verified by Origin. JSON bodies use text/plain to avoid CORS preflights.
Site throttling emits an ingestion_throttled marker at most once per site/location/minute,
subject to approximate rate limits. It signals potentially incomplete data, not the number of
dropped requests; source throttling, outages and sampling can also make data incomplete.
Before production, verify account-wide headroom, review the global ingestion budget,
and configure monitoring/alerts and rollback. Do not rely on CORS or these rate limits alone.
The source address is used transiently by the Cloudflare rate limiter, not in event data or logs.

Dry run: `pnpm dlx wrangler@4 deploy --dry-run -c worker/analytics/wrangler.jsonc`.
No deployment is performed by this change. The kill switch is ANALYTICS_ENABLED=false; do not turn
it on until the privacy and production checklist in #277 passes. The app needs matching
VITE_ANALYTICS_ENABLED and VITE_ANALYTICS_ORIGIN variables and a narrowly scoped connect-src;
see the [activation procedure](../../docs/analytics/activation.md) for the build, stop, `drain`
and rollback steps, and [private reporting](../../docs/analytics/runbook.md) for the read-only CLI.

Consent and event tiers are enforced in the browser; the anonymous collector cannot verify
consent. It accepts the same strictly validated event schema without identifiers.
