# Social previews: measurements and platform checks

The catalog is described in README → Deploy → Social previews and public pages. This file records
what was measured and what has not been checked.

## Measured

`pnpm catalog` on 35 bundled layouts and no community layout (a developer machine, DejaVu Sans):

| What | Result |
| --- | --- |
| PNG images | 666 (the app's generic card, 35 layouts, 630 pairs with 35 self-comparisons); 665 drawn |
| Primary ordered pages | 1,260 (35 layout pages, 1,225 ordered pairs) |
| Catalog size | 31.0 MB, 1,926 files |
| Whole site (app, corpora, catalog) | 42.3 MB |
| Drawing everything | 80 s (0.2 s when nothing changed) |
| Pages served and checked over HTTP | 1,260, each with a 200, an HTTPS image, a canonical, and the slash redirect |

The CI run prints the same numbers in its job summary; compare them with these before raising a
budget.

## Checked

Discord, 2026-12-17, against the published site:

- A layout page (`/layout/night/`) showed its card: the title "Night — LayerBench", the
  description, and the 1200 × 630 image with the layout's name, author, base layer and thumbs.
- A homepage share link (`/?share=…`) showed the generic card: the app's title, description and
  `/preview/default.png`, as every `/?share=` link should.

## Not checked

A comparison page on Discord, and any page on WhatsApp, Slack and LinkedIn. Open a layout page and
a comparison page in each, and note here what showed. Until then they are unverified.
Known limits: platforms cache a card by its URL for hours to weeks; Discord and Slack refetch after a
delay, LinkedIn's Post Inspector and Facebook's Sharing Debugger refetch on request, WhatsApp keeps
the first card seen for a link. A card therefore changes reliably only with its URL.

GitHub's Pages limits (1 GB site, 100 GB a month of bandwidth, 10 builds an hour for a branch
deployment) are a free-tier fit for this catalog; the Actions minutes of a public repository on
standard runners are unmetered.
