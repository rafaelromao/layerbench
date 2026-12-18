# Operator decision: analytics

**Current policy (deployed 2026-12-17).** The app and landing page collect essential counts and
Cloudflare Web Analytics page views without a visitor settings switch, including under Global
Privacy Control (GPC). Optional product events require opt-in under notice revision 3 and remain
off under GPC. Earlier `none` and `off` preferences do not authorize optional events or stop
essential measurement. See the [operator decision and production verification](https://github.com/rafaelromao/layerbench/issues/277#issuecomment-7820216590).

The operator accepted the recorded risks. Legitimate interest is the operator's assessment,
not a finding that it applies in every jurisdiction or that prior consent is never required.
This decision does not waive any right to object or other applicable rights. Privacy requests go
to [GitHub issues](https://github.com/rafaelromao/layerbench/issues).

**Previous policy (superseded).** First-party collection began on both sites on 2026-12-14 with
essential counts on by default and an opt-out. Web Analytics was added on 2026-12-16 under the
same switch. The 2026-12-17 deployment removed that switch; it did not start collection.

First-party events, plus Cloudflare's page-view counter as accepted below. No tracking cookie,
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
of ingestion. Third-party code executes with access to the app's GitHub state;
removing a script cannot reliably cancel its existing listeners. On that evidence the beacon was
not loaded on either site at the time. No native dashboard, geography, unique visitors,
browser/device, raw referrers or Core Web Vitals from our own events. See
[Cloudflare RUM](https://developers.cloudflare.com/speed/observatory/rum-beacon/). The operator
later accepted the beacon on both sites for page views and countries; see below.

## Review and disclosure requirements

These are review and risk-management requirements, not a claim that independent legal review
was completed. The initial and subsequent deployment decisions are recorded above.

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

## Web Analytics on both sites (2026-12-16)

The operator accepted Cloudflare Web Analytics on both sites, with these limitations: the script runs
inside the app, where a signed-in visitor's GitHub session is in use, and Cloudflare receives the
addresses of pages opened, including public layout and compare addresses. What has been sent cannot
be taken back. Site tokens are public page settings, stored as repository variables
(`VITE_WEB_ANALYTICS_TOKEN` for `layerbench.github.io`, `LANDING_WEB_ANALYTICS_TOKEN` for
`rafaelromao.github.io/layerbench`).

The 2026-12-13 audit found that the beacon reports paths and a DOM selector canary in vitals, and
that a script in the page can read the app's GitHub session state. A 2026-12-16 re-audit served the
beacon to the live app with every request intercepted: long share links, short share codes,
sign-in returns (`code` and `state`) and route changes sent no canary; reports named page paths
only, without query strings or fragments. CSP allows the specific third-party beacon script URL and its report
address; the script is not isolated from the page. Under the **superseded 2026-12-16 policy**
(notice revision 2), disabling essential counts stopped our events and blocked the beacon;
GPC also blocked both tiers. Neither that visitor control nor that GPC behavior applies to
essential measurement under the current policy. The script's trust-boundary risk remains accepted,
not resolved by isolation.
