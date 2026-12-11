# Analytics privacy contract

Parent: #270. This foundation does not activate telemetry.

## Scope and preference

The application and its separate landing page may use Cloudflare Free analytics only after the
deployment gates below pass. Both must honor Global Privacy Control and a locally stored explicit opt-in.
The preference is not an identifier. Separate app and landing keys keep the choices independent,
including on the local preview. The landing origin rafaelromao.github.io is shared with other
project pages; namespacing avoids accidental collisions, not access by same-origin scripts.
Default permission is off everywhere; explicit opt-in and an independently validated production
configuration are required. Inaccessible or malformed storage and failed preference writes fail
closed. Obtain informed consent after publishing the final disclosures; no pre-activation choice
is a substitute for the legal and security review.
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
credentials and referrer, and clear pending events on opt-out. Drop failures; no offline queue.

## Activation gates

- [ ] Blocking: review applicable GDPR/LGPD and other privacy obligations, provider terms, data categories,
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
