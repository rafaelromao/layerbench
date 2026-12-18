# Analytics privacy contract

Parent: #270. First-party analytics has been enabled in production since 2026-12-14.
See the [decision record](decision.md) and the [2026-12-17 deployment evidence](https://github.com/rafaelromao/layerbench/issues/277#issuecomment-7820216590).

## Scope and preference

The application and its separate landing page use Cloudflare Free analytics. Essential audience
counts run without a settings switch, including under Global Privacy Control (GPC). Optional
product events require affirmative consent. The stored choices are `all` and `essential`;
earlier `none` and `off` choices keep optional events off but do not stop essential collection.
GPC, malformed or unreadable storage and failed writes disable optional events. Preferences are
not identifiers. Separate app and landing keys keep choices independent, including in local
preview. The landing origin rafaelromao.github.io is shared with other project pages; namespacing
avoids collisions, not same-origin access.

The essential tier contains `app_opened`, `feature_opened` and `landing_opened` with bounded
route/feature values only, and Cloudflare Web Analytics page views and visitor countries on both
sites. All remaining events are optional. In particular, `operation_failed` can reveal an attempt
to sign in, share or submit and is not audience measurement.

The operator accepted the documented risks and assessed legitimate interest as the basis for
essential measurement where applicable. That is not independent legal advice or proof of an
exemption, eligibility or anonymity. Applicable rights, including the right to object where it
applies, are not waived; prior consent may be required in some jurisdictions.

Optional analytics require informed consent with equally prominent choices and withdrawal. Each
site pairs `all` with the current `:notice` revision (3) only when the visitor opts in on that
site. Bump the revision when disclosure changes materially. Without a matching revision, ask
again before sending optional events. Treat earlier `none`, `off` and `essential` as optional
refusals; an earlier `on` is not consent.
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

Cloudflare Web Analytics receives page paths and visitor country, plus performance and DOM
signals its beacon collects. The 2026-12-16 intercepted re-audit did not observe the synthetic
share or sign-in canaries in the tested flows; this does not establish that all beacon payloads
exclude sensitive values. Its script runs in the app's origin and can read what the page can.
The operator accepted that risk on 2026-12-16. CSP allows the specific third-party script URL and its report
address. Neither optional withdrawal nor GPC stops the beacon under the current policy.

Do not add tracking cookies or session recordings. Use memory-only bounded batches, omit
credentials and referrer, and discard pending events of withdrawn tiers. Drop failures; no offline queue.

## Deployment evidence and remaining caveats

- The [2026-12-17 production check](https://github.com/rafaelromao/layerbench/issues/277#issuecomment-7820216590) confirmed essential events and the beacon on both
  sites with GPC enabled. The live collector accepted an essential batch (204) and rejected
  optional and mixed batches (403) carrying `Sec-GPC: 1`. The app had no essential switch; the
  landing page showed the notice and the optional-only control.
- The 2026-12-13 and 2026-12-16 intercepted payload audits are documented in the
  [decision record](decision.md). A path and a DOM selector canary were observed in the earlier
  audit; the later tested flows did not reproduce them. Same-origin script access remains.
- The 2026-12-16 withdrawal and GPC checks validated the previous opt-out policy only. They do
  not show that the current essential counts or beacon can be disabled by visitors.
- Review provider terms, data categories, retention, disclosures and the rights procedure as
  applicable. The recorded operator assessment does not resolve possible prior-consent
  requirements or the absence of an LGPD reference in the reviewed provider terms.
- Revalidate payloads, optional consent, withdrawal and GPC on both sites when the policy or
  provider behavior changes. Keep analytics independent from authentication and sharing, and
  monitor shared Free-tier budgets with `monitor.mjs`.

Page views also reach the private daily aggregates: per site and day, the total, countries,
first path segments, referring hosts and device types Cloudflare counted, with no visitor
identifier, full path, query string or fragment. They are retained like the other daily totals.
Provider retention: Cloudflare Web Analytics about six months (184 days configured), Analytics
Engine three months; plus private daily aggregates in dedicated D1 storage within Free limits. No
raw event archive. Disable ingestion/collection and page counting independently if quotas, privacy
or reliability checks fail. Operator reporting reads the aggregates only: the read-only CLI with a
D1 Read token and the private dashboard Worker behind a strong `DASHBOARD_TOKEN` secret. Neither
collects new data, writes D1 or exposes aggregates publicly.
