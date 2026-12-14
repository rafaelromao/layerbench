# Analytics privacy contract

Parent: #270. This foundation does not activate telemetry.

## Scope and preference

The application and its separate landing page may use Cloudflare Free analytics only after the
deployment gates below pass. Essential audience counts are permitted by default, with a right
to object; optional product events require affirmative consent. The three stored choices are
`all`, `essential` and `none`. No choice permits essential only. Turning essential off also
turns optional off. Global Privacy Control, malformed or unreadable storage and failed writes
disable both tiers. Preferences are not identifiers. Separate app and landing keys keep
the choices independent, including in local preview. The landing origin rafaelromao.github.io
is shared with other project pages; namespacing avoids collisions, not same-origin access.

The proposed essential tier contains app_opened, feature_opened and landing_opened with
bounded route/feature values only. All remaining events are optional. In particular,
operation_failed can reveal an attempt to sign in, share or submit and is not audience measurement.
The proposed basis is limited audience measurement with objection, where an exemption or
legitimate interest is actually applicable. Neither eligibility nor anonymity is established by
this design alone; the operator must confirm the exact scope, necessity, proportionality,
provider processing, disclosures and applicable legal basis under #277 before enabling it.
Optional analytics require informed consent with equally prominent choices and withdrawal.
If essential measurement is not approved, keep collection disabled until a compliant design
is implemented. No pre-activation preference substitutes for informed consent. Each site pairs
`all` with a fixed `:notice` revision only when the visitor opts in on the active site. This
revision is identical for everyone. Bump it on material changes to the disclosure. Without a
matching revision, ask again before sending optional events. Preserve `none`, the earlier
`off` objection and `essential` across activation; an earlier `on` is not consent.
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

Do not add tracking cookies or session recordings. Use memory-only bounded batches, omit
credentials and referrer, and discard pending events of withdrawn tiers. Drop failures; no offline queue.

## Activation gates

- [ ] Blocking (#277): confirm the essential audience-measurement exemption or other lawful basis,
  objection mechanism and optional consent under applicable GDPR/ePrivacy, LGPD and other laws;
  review provider terms, data categories,
  processing/retention, and document the operator's decision and contact/rights procedure.
- [ ] Verify actual Web Analytics payloads and headers on both origins, including synthetic private
  URL state, generated share entry documents, route changes, performance entries and DOM selectors.
- [ ] Review the SPA's script trust boundary: it holds GitHub credentials and currently permits
  only same-origin scripts. A third-party script is not isolated from the app by CSP; do not add
  it without an explicit security review and a safe isolation design. Prefer sanitized first-party
  route events if safe beacon operation cannot be proven. Document measurement gaps.
- [ ] Verify post-opt-out and GPC behavior, including already-loaded scripts and cross-tab changes;
  if a beacon cannot be stopped, do not load it in that document.
- [ ] Publish accurate provider/retention disclosures, configure site tokens, validate GraphQL/SQL
  access and Free-tier budgets. Keep analytics independent from authentication and sharing.
- [ ] Pass relevant unit/E2E tests and operator approval before production enablement.

Planned retention: provider-native raw retention only, plus private daily aggregates in dedicated
D1 storage within Free limits. No raw event archive. Disable ingestion/collection independently if
quotas, privacy or reliability checks fail.
