# Analytics privacy contract

Parent: #270. Analytics is enabled in production since 2026-12-14 ([decision](decision.md)).
The 2026-12-17 changes below are proposed and require a fresh legal and deployment review.

## Scope and preference

The application and its separate landing page may use Cloudflare Free analytics only after the
deployment gates below pass. Essential audience counts are proposed as mandatory, including
under Global Privacy Control; optional product events require affirmative consent. The stored
choices are `all` and `essential`; earlier `none` and `off` choices keep optional events off
but would no longer stop essentials. Global Privacy Control, malformed or unreadable storage
and failed writes disable optional events. Preferences are not identifiers. Separate app and landing keys keep
the choices independent, including in local preview. The landing origin rafaelromao.github.io
is shared with other project pages; namespacing avoids collisions, not same-origin access.

The essential tier contains app_opened, feature_opened and landing_opened with
bounded route/feature values only, and Cloudflare Web Analytics page views and visitor countries
on both sites without a settings switch. All remaining events are optional. In particular,
operation_failed can reveal an attempt to sign in, share or submit and is not audience measurement.
The proposed basis is legitimate interest, where applicable. Neither eligibility nor anonymity is established by
this design alone; the operator must confirm the exact scope, necessity, proportionality,
provider processing, disclosures and applicable legal basis under #277 before enabling it.
Optional analytics require informed consent with equally prominent choices and withdrawal.
If essential measurement is not approved, keep collection disabled until a compliant design
is implemented. No pre-activation preference substitutes for informed consent. Each site pairs
`all` with a fixed `:notice` revision only when the visitor opts in on the active site. This
revision is identical for everyone. Bump it on material changes to the disclosure. Without a
matching revision, ask again before sending optional events. Treat earlier `none`, `off` and
`essential` as optional refusals; an earlier `on` is not consent.
No collection in development, tests, previews, or forks by default.

## Data contract

Allow only fixed event names and bounded, explicitly approved dimensions: canonical route/feature,
bundled or verified public layout ID, public/custom category, template or format enum, language
enum, duration bucket, storage destination, predefined operation/error category, CTA enum.
Never include custom layouts, their names or identifiers, serialized state, corpora, rules, macros,
keymaps, raw share IDs, URLs (including query/fragment), GitHub identities or tokens, gist IDs,
arbitrary error strings, stack traces, persistent user/session identifiers, fingerprinting, or
explicitly stored IP addresses. Provider traffic measurement may process request metadata; document
the exact provider fields and purposes before enabling it. Do not promise full anonymity merely
because an analytics provider is cookieless.

Cloudflare Web Analytics receives page paths (no query strings or
fragments; share codes and sign-in codes are not reported) and visitor country, plus performance
and DOM signals its beacon collects. Its script runs in the app's origin and can read what the page
can; the operator accepted that risk on 2026-12-16. CSP allows only that script URL and its report
address. Under the proposed policy neither optional withdrawal nor GPC stops the beacon.

Do not add tracking cookies or session recordings. Use memory-only bounded batches, omit
credentials and referrer, and discard pending events of withdrawn tiers. Drop failures; no offline queue.

## Activation gates

Evidence below was checked on 2026-12-16 under the previous policy. It does not approve the
2026-12-17 proposal. None of this is a legal review.

- [ ] Blocking (#277): confirm the essential audience-measurement exemption or other lawful basis,
  objection mechanism and optional consent under applicable GDPR/ePrivacy, LGPD and other laws;
  review provider terms, data categories,
  processing/retention, and document the operator's decision and contact/rights procedure.
  *The operator's own assessment: legitimate interest with objection, optional events by consent,
  Cloudflare's processing terms accepted. Open: some countries may require consent first, and those
  terms do not mention LGPD.*
- [x] Verify actual Web Analytics payloads and headers on both origins, including synthetic private
  URL state, generated share entry documents, route changes, performance entries and DOM selectors.
  *Audited 2026-12-13 and again 2026-12-16 on the live app with requests intercepted: reports named
  page paths only; long and short share links, sign-in returns, queries and fragments carried no
  canary. The DOM selector signal and same-origin script access remain; accepted 2026-12-16
  ([decision](decision.md)). First-party payloads were checked on both live sites.*
- [x] Review the SPA's script trust boundary: it holds GitHub credentials and currently permits
  only same-origin scripts. A third-party script is not isolated from the app by CSP; do not add
  it without an explicit security review and a safe isolation design. Prefer sanitized first-party
  route events if safe beacon operation cannot be proven. Document measurement gaps.
  *The operator accepted the beacon on 2026-12-16; CSP allows only its script URL and report
  address. No other third-party script is added.*
- [x] Verify post-opt-out and GPC behavior, including already-loaded scripts and cross-tab changes;
  if a beacon cannot be stopped, do not load it in that document.
  *On withdrawal a second CSP blocks the beacon report address; switching off before load adds no
  script; GPC and malformed storage fail closed. Tests, plus the built app and published landing
  page in Brave with requests intercepted.*
- [x] Publish accurate provider/retention disclosures, configure site tokens, validate GraphQL/SQL
  access and Free-tier budgets. Keep analytics independent from authentication and sharing.
  *Site tokens are repository variables; notice revision 2. Cloudflare Web Analytics keeps page
  measurements about six months (184 days configured). Budgets are checked with `monitor.mjs`.*
- [x] Pass relevant unit/E2E tests and operator approval before production enablement.
  *Approved 2026-12-14; Web Analytics accepted 2026-12-16.*

Page views also reach the private daily aggregates: per site and day, the total, countries,
first path segments, referring hosts and device types Cloudflare counted, with no visitor
identifier, full path, query string or fragment. They are retained like the other daily totals.
Provider retention: Cloudflare Web Analytics about six months (184 days configured), Analytics
Engine three months; plus private daily aggregates in dedicated D1 storage within Free limits. No
raw event archive. Disable ingestion/collection and page counting independently if quotas, privacy
or reliability checks fail. Operator reporting reads the aggregates only: the read-only CLI with a
D1 Read token and the private dashboard Worker behind a strong `DASHBOARD_TOKEN` secret. Neither
collects new data, writes D1 or exposes aggregates publicly.
