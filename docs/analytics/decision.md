# Operator decision: analytics

**Decided 2026-12-14:** essential counts are on by default, on a legitimate interest with a right
to object. Optional events need opt-in. Privacy requests go to
[GitHub issues](https://github.com/rafaelromao/layerbench/issues).

**Collection is still off.** Provisioning production and enabling collection are separate approvals.

First-party events only. No third-party script, tracking cookie,
visitor key or session identifier. The collector receives network metadata including source IP
and origin. Cloudflare processes that metadata for delivery, security and rate limiting;
the event dataset does not contain IPs. A public endpoint cannot authenticate attribution.

On 2026-12-13 a clean Brave context served a synthetic document and the downloaded
`https://static.cloudflareinsights.com/beacon.min.js` (SHA-256
`637381256384554e1cc3309a62fb238a51b83e7f10b2a56d8ba15dbc73ca762e`) with a dummy
token, `no-referrer`, SPA enabled and service workers blocked. All network requests were
intercepted locally. The initial POST contained a layout path canary, a history push to
`/s/<canary>` exposed both paths, and the vitals POST included a DOM selector canary.
The query and fragment canaries were not observed. This is payload evidence, not evidence
of ingestion. Third-party code would also execute with access to the app's GitHub state;
removing a script cannot reliably cancel its existing listeners. Do not register or load the
beacon on either site. No native dashboard, geography, unique visitors, browser/device,
raw referrers or Core Web Vitals. See [Cloudflare RUM](https://developers.cloudflare.com/speed/observatory/rum-beacon/).

## Still required before collection

1. Record the basis for the essential counts (document and canonical route only) under GDPR/ePrivacy
   and LGPD where applicable: necessity, balancing, right to object, provider terms/DPA,
   subprocessors, transfers, retention and rights process. No claim of automatic exemption or
   anonymity.
2. Confirm informed opt-in for [optional events](events.md), including public layout IDs,
   categorized failures, sign-in completion, timing and acquisition buckets. GPC and withdrawal
   stop future delivery; already accepted records cannot be linked back to an individual.
   Provider-native retention is three months for Analytics Engine, with only private daily
   aggregates retained indefinitely within quota. No separate raw archive.
3. If default-on measurement is not justified, keep both sites disabled pending an opt-in-only
   variant with equally prominent decline and accept. If performance or attribution is not
   approved, omit those events. Verify final public copy and revision before activation.
4. Record the approved scope, disclosure revision, date, owner, staging evidence and rollback
   contact privately. Provisioning, legal acceptance and production enablement are separate decisions.
