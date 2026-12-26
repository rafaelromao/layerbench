# The layout session is the only writer of the layout in the link

In Analyze the link carries the layout being edited, and the layout session is the only thing that
writes it there: a change of `layout=` that the session did not make means a followed link, Back or
the picker, and opens the layout afresh. Anything else writing `layout=` would be taken for one of
those and reopen the layout, losing its undo history. A view that writes the link itself has to tell
the session about each write before it happens, and the order is easy to get wrong. So the session
reaches the router through a small link port (read, write, check, follow), adapted to the router in
the app and kept in memory in tests, and the same contract tests run against both.

The port is `LinkPort` (`layout-session/session.ts`), and both links implement all of it: reading
(`current`, and `revision`, the count of navigations the link has seen, which tells the session
that one overtook a pick still being resolved or a checkpoint it kept), writing (`write`;
`checkpoint`, which holds an unsaved edit under a local-draft reference; `restore`; `openSaved`;
`commitRename`), the checks made before a write the user asked for (`canOpen`, `canRename`), and
following (`subscribe`). `RouterLink` is the router's link and `MemoryLink` (`test/memory-link.ts`)
the one in memory; the memory link refuses checkpoints unless it is made with `checkpoints: true`,
as the session's own tests were written against a link that keeps none. What one write puts in
Analyze's address both decide with one pure rule, `nextAnalyzeSearch` in
`layout-session/analyze-search.ts`: from the search before, the write, the layout stored, a custom one or a variant, that a draft too
long for the address falls back to, and the address budget, it gives the search to put there (the
one before when the write is refused), the reference the link then holds, what to tell the user and
the layer a paired selection settled on, in their order, whether the draft was published, and the
layout stored to fall back to next. Beside it, `fallbackForWrite` updates that fallback before the
address is read and `tell` tells what the write told, in order. Its table tests run it alone and
through the router's link; `link-port.test.tsx` holds both links to the port's contract, and
`link.test.tsx` both under the session. The session takes a `SessionLink`, the port with only
`current`, `write` and `subscribe` required, so a test can hand it a stub of a few members; it calls
the others only where the link has them.

Analyze's selected layer is paired with the link in two halves. The link's half is the draft update
the session hands it with a draft (`DraftUpdate`), which `nextAnalyzeSearch` asks and tells. The
editor's half has one owner, `LayerLink` in `layout-session/layer-link.ts`: which selection waits
for its draft to land, which is kept in this tab only, and which layout the address's layer index
was last known to match, with its rules as pure functions beside it (`resolveLayer`,
`addressLayerOn`, `publishedAt`, `draftStep`). `views/analyze/Workbench.tsx`, keyed by the opening,
makes it once per opening and drives it from two effects, in this order in a commit: the one that
follows the editor's layout (`draft`, whose answer it hands the session's `edited`), then the one
that follows the address (`followAddress`). Run the other way round, the address would take a new
layer's index ahead of its draft. Workbench keeps the history subscription and hands the layer link
the count of history steps. `layer-link.test.ts` holds the rules in tables and the owner at that
seam: a stale selection told apart by the pair's identity and the history count (`current`), a
stale settle by the pair's identity alone, the order of the two steps, the fallback to a saved
layout. The layer itself is still written to the address outside the port, by Workbench's
`setParams`: the address step decides when and is handed it, and the board's gestures
(`stopPlaying`, `selectLayer`, a rule item) call it after asking the layer link.

A public path is an opening and sharing form, not a second address for the active view. Opening one
resolves it once to the router's ordinary Analyze or Compare address. Only an explicit Share action
offers the readable public path; the shell never mirrors an active view into the address bar.

Keeping a public path visible after opening it was also tried with route masking, but the real-browser
check did not render the view reliably through that mask. Rewriting the address from the shell instead
would make browser history and router state disagree, and could make a session mistake an external
navigation for its own link write. Resolve-once redirects avoid both risks while the ordinary
interactive URL keeps its settings and layer state.
