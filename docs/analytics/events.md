# Product event semantics

- layout_opened: a successful editor opening, not the session's own inline-address rewrites.
  A draft retains its verified public source attribution; no custom identifiers are sent.
- layout_saved: a successful user save, classified by the configured storage destination
  (local only or GitHub sync enabled). GitHub means sync is intended, not that an upload
  has completed; the existing local-first storage may finish syncing later.
- layout_created and layout_saved overlap intentionally. Do not sum them as independent users.
- layout_imported: a successful import into the editor or library, counted once per accepted
  text/JSON preview, or once when a keymap import is saved.
- operation_failed: fixed categories, not exception strings or server response text.

All metrics count events, not users or sessions. Delivery is best effort.
