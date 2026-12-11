# The layout session is the only writer of the layout in the link

In Analyze the link carries the layout being edited, and the layout session is the only thing that
writes it there: a change of `layout=` that the session did not make means a followed link, Back or
the picker, and opens the layout afresh. Anything else writing `layout=` would be taken for one of
those and reopen the layout, losing its undo history. A view that writes the link itself has to tell
the session about each write before it happens, and the order is easy to get wrong. So the session
reaches the router through a small link port (read, write, follow), adapted to the router in the app
and kept in memory in tests, and the same contract tests run against both.

A public path is an opening and sharing form, not a second address for the active view. Opening one
resolves it once to the router's ordinary Analyze or Compare address. Only an explicit Share action
offers the readable public path; the shell never mirrors an active view into the address bar.

Keeping a public path visible after opening it was also tried with route masking, but the real-browser
check did not render the view reliably through that mask. Rewriting the address from the shell instead
would make browser history and router state disagree, and could make a session mistake an external
navigation for its own link write. Resolve-once redirects avoid both risks while the ordinary
interactive URL keeps its settings and layer state.
