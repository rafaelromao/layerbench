# Product event semantics

- layout_opened: a successful editor opening, not the session's own inline-address rewrites.
  A draft retains its verified public source attribution; no custom identifiers are sent.
- layout_saved: a successful user save, classified by the configured storage destination
  (local only or GitHub sync enabled). GitHub means sync is intended, not that an upload
  has completed; the existing local-first storage may finish syncing later.
- layout_created and layout_saved overlap intentionally. Do not sum them as independent users.
- layout_imported: a successful import into the editor or library, counted once per accepted
  text/JSON preview, or once when a keymap import is saved.
- operation_failed: optional only. Fixed categories, not exception strings or response text.
  Count terminal failures such as a refused submission, session exchange, save, publication,
  clipboard export or language measurement. Never count typing an invalid preview as a failure.
- app_opened: the first canonical route in a document. feature_opened: the initial route and
  subsequent route changes, ignoring search, fragment, layout and layer changes within a route.
- landing_opened: one landing document load, restricted to `/layerbench/` and its slashless form.
  These three counts alone are the essential tier, which has no switch. Everything below is
  optional.
- page_loaded: once per document with existing optional consent, checked again at delivery.
  DOMContentLoaded end time, not Core Web Vitals. Buckets in ms: [0,100), [100,500),
  [500,2000), [2000,∞), or unknown. Source is unknown when no referrer, otherwise GitHub,
  LayerBench hosts or external. No URL, selector, domain string or performance entry sent.
- landing_cta_clicked: trusted clicks on the annotated app, guide and repository buttons/links.
- comparison_opened: a new ordered pair after both current layouts compile. Only bundled IDs;
  no names, IDs or content of inline, local or community layouts.
- corpus_selected: an explicit primary or secondary picker selection. Unrecognized languages
  become `other`; custom text is always `other`. No names or text.
- analysis_completed: one completed **Measure languages** invocation, `mixed` and a duration
  bucket covering the entire action. Editing, ranking and automatic updates are not clicks.
- layout_exported: YAML or PNG download initiated, clipboard promise resolved, or a whole
  unedited JSON document copied. Browser file persistence is not observable.
- share_created: a public or regular link successfully copied, or a new short link confirmed
  (not a cached link, a render or an image preview). share_opened counts verified share entries.
  Static public addresses cannot be attributed to shares and are counted as ordinary opens.
- rules_customized, github_signin_completed and community_layout_submitted: successful rule
  save, completed exchange and new submission respectively. No identity or content.

All metrics count events, not users or sessions. Delivery is best effort.
