# LayerBench

> **Using LayerBench?** Open it at [layerbench.github.io](https://layerbench.github.io); what it is
> and how it compares is on [its page](https://rafaelromao.github.io/layerbench/). Everything for
> users is in the [guide](docs/guide/README.md), which is also in the app under **Guide**. Saving
> your work to GitHub is in [Saving and sharing](docs/guide/saving.md).
>
> **This README is for working on LayerBench's code and deploying it.** Metric definitions and
> their sources are in the [glossary](docs/METRICS.md).

Keyboard layout analyzer for complex keymaps. It **simulates** how a text corpus is actually
typed on a keymap — one-shot and momentary layers, layers armed by macros, adaptive keys, repeat
keys, multi-letter macros, combos, sticky shift, caps word — and computes the Keyboard Layouts Doc
metrics (SFB, SFS, scissors, LSB, alternation, rolls, redirects, usage, effort) on the resulting
**physical key stream**. Every rule is data: toggle it, re-parameterize it, remove it, or compose a
new one.

Every layout is shown and ranked by two numbers: **Effort**, how far the fingers move to type the
text, thumbs, layer keys, combos, scissors and stretches included, and **SFB**, how often one finger
presses two keys in a row. Both are rules of the rule set in force: under the *cyanophage-like*
rules, Effort is cyanophage's cost for each key. Where the definitions and costs come from is under
[Implementation and attribution](#implementation-and-attribution).

Everything runs in the browser, and no account is needed. None of your work leaves the page unless
you sign in with GitHub to keep it in your own account.

Analytics builds default to off. See the [privacy contract](docs/analytics/privacy.md) and
[operator instructions](docs/analytics/activation.md). Check Storage in the app and Privacy on the
landing page separately. When enabled, basic visit and feature counts help us understand how the
sites are used. Optional analytics are a separate choice: they’re off unless you allow them, and
Global Privacy Control keeps them off.

## Structure

- `packages/core`: the engine, meaning geometry, the keymap model, the ZMK-faithful simulator, n-gram
  tables, the rule engine and analysis. Pure TypeScript with one runtime dependency; it runs in a
  worker and in Node.
- `packages/corpora`: builds the corpus samples the app serves.
- `apps/web`: the single-page app. The engine runs in a Web Worker, so a million-symbol analysis
  never blocks the interface.
- `worker/` (`@layerbench/worker`): the Cloudflare Workers. `auth.ts` signs in with GitHub (its
  handlers are in `worker/server/`, which the dev server runs too) and serves short links;
  `analytics/` collects, aggregates and shows the analytics. Its Vitest tests are in
  `worker/server/`; the `.mjs` scripts' tests (`*.test.mjs`, run by `node --test`) sit beside them.
- `apps/web/src/contract/`: what the page and the Workers send each other (the share target, the
  analytics events, the sign-in server's answers) and what both must have alike (where LayerBench is
  published, `deployment.ts`, and base64url), imported by both and importing nothing.
- `docs/guide`: the user guide, shown in the app under **Guide**. `docs/site`: the landing page.

`apps/web/src/build/boundaries.test.ts` holds these parts to their places, from the imports: core
imports nothing outside itself and loads no cycle, no module of core the page or a Worker loads
imports Node, the page and the Workers meet only in the contract, and a path into core's folder
from outside it is one the test lists.

## Routes

| Route | View |
|---|---|
| `/library` | Bundled and custom layouts, sorted by Effort, SFB, name or home row; imports |
| `/analyze` | Analysis and editing of one layout |
| `/compare` | Two layouts side by side |
| `/rules` | Rule sets: enable, re-parameterize, compose, save |
| `/corpus` | Shipped corpora, and custom ones from pasted or uploaded text |
| `/guide` | The user guide and the metric glossary, from `docs/` |

`/` opens the Library. The address of Analyze and Compare keeps the whole view, so a reload or Back
returns to it; **Share** → **Link** shares the layouts alone, by the contract in
`apps/web/src/contract/share-contract.ts` that the Worker checks too. Ordinarily the layout travels in the address as
`#layout=inline:…`: after the `#`, which the browser keeps to itself, so a long one cannot make the
request too long for GitHub Pages to answer (`apps/web/src/url/fragment.ts`). Analyze writes every
layout it has open into its link that way, a custom one too, with its id inside, so the link can be
sent: opened where that id is saved, it is the custom layout again, marked unsaved where its
contents differ, and Save saves over it; anywhere else it is a layout of its own, saved as a copy,
unless the layout turns up first, as signing in brings it, when Save saves over it. A
draft carries the id of the custom layout it is an edit of, or none for one never saved. Links name
a custom document as `custom:<id>`.

An unsaved edit first stays in tab memory under a local reference while its inline address is
prepared; an oversized draft stays there. A local reference can be reopened within the tab, but not
after a reload or tab close; a missing local draft reports an error. Share separately checks whether
the layout fits its limits.

## Storage in the code

`apps/web/src/storage` holds the adapters behind `useStorage()`:

- `IndexedDbAdapter` always holds a copy, written first.
- When someone is signed in, `CompositeStorage` adds a remote copy: `GistAdapter`, with one secret
  gist per collection in their account.

The sign-in state, the trip to GitHub, the in-memory access token and the sealed session the page
keeps are in `apps/web/src/auth/github-session.ts`. The server half is
`worker/server/github-auth.ts`.

## Bundled layouts

The layouts that come with the app are written as data in `packages/core/src/layouts/` (`classic.ts`,
`small.ts`), each as its author published it: the letters and marks of its base layer, its author's
thumbs and the layers its author's keymap defines, as Magic Romak has its keymap's Numbers and
Symbols and Romak its write-up's Alpha 2 and Ç extension, with the Numbers and Symbols of its
author's Magic Romak keymap. A layout made in the editor can start
with the default Numbers, Symbols and Accents layers (`defaultLayers` in `templates.ts`), and then
holds home row mods. A bundled layout holds them only where its author's keymap does: Magic Romak, Magic Sturdy, the three Hands Down with their own layers and Ben Vallack Piano,
each key still typing what it did (`withHomeRowMods` in `templates.ts`). The languages each is for
are the ones its author states, in its definition (`languages`): a text in a language, or a corpus
of one, that the author's page or keymap names counts, and a layout whose author states none is for
English. A test holds each language to one the layout types every letter of. The editor's **Measure
languages** adds the languages a layout performs well in: its Effort on the language's news text,
on the rules the Library ranks on, is in the better half of the bundled layouts' (`lang/performance.ts`).
`pnpm languages` writes those layouts' Efforts on each language, lowest first, to
`lang/efforts.json`, which the button counts a layout's own Effort against, and a test fails when
the file drifts. A new one joins them as a document: a custom layout, added by pull request as it is saved. Merging
the pull request is the approval, and the deploy that follows puts it in everyone's Library. A
layout can also join with no deploy, as a community layout, by **Submit** in the app
([below](#community-layouts)).

1. In the app, give the layout its name, its author, and in Settings, if it has one, its link to
   where it comes from: the author's firmware, keymap or page. Save it, and copy its LayerBench JSON
   from the editor's **Export** panel. Signed in, it is also in your "LayerBench: saved layouts"
   gist.
2. On a branch made from develop, add it as `packages/core/src/layouts/documents/<id>.json`, named by
   its `"id"`, as copied.
3. In `packages/core/src/layouts/documents.ts`, import the file and add it to `DOCUMENTS` under its
   id.
4. Name it on the landing page, in the list under the layouts heading in `docs/site/index.html`,
   and update the count in that heading.
5. Run `pnpm languages`, then `pnpm goldens`: the new layout's Effort on each language joins the
   stored ones, which may move another layout out of the better half of one for **Measure
   languages**, and the documents are written again.
6. `pnpm test` checks that it is exactly what LayerBench saves, is named by its id, names an author
   (a link is optional, and an http(s) URL when given), has a name and an id no other layout has,
   types the whole alphabet and a space, names at least one language (`"languages": ["en"]` when
   its author states none; one the Library sends to join them is given that when it names none),
   names only languages it types every letter of, and is on the landing page.
7. Open the pull request. The `layouts` workflow runs those checks in a few minutes, sooner than the
   whole of CI, and writes a summary on its run's page for the review: each new or changed layout
   with its link, a link that opens it in the app as it would be bundled, and its Effort and SFB
   on the texts of its languages, placed among the bundled layouts as the Library ranks them.

A change to a bundled layout can be proposed from the app too: **Save** on one offers **Propose
change**, and the sign-in Worker opens, as the GitHub App, a pull request into develop from
`library/<login>/change/<id>` that carries the layout in `.library/request.json`. The
`library-edit` workflow applies it on that branch (`pnpm library-edit`; a layout written in code
becomes a document, `packages/core/src/layouts/library-edit/`), runs `pnpm languages` and
`pnpm goldens`, and pushes the result as the App, so CI checks what would be merged; CI fails while
a request is still on a branch (CI waits for the `library-edit` run while it applies one, and fails
only if that run ends and nothing replaced it). `library-edit` also titles the pull request as
`CONTRIBUTING.md` asks, when the sign-in server deployed does not yet. What is pushed to the branch
after that is left as it is. Where a
layout is written, in code or as a document, fails no test: the core suite passes with fifteen
layouts written in code made documents unchanged, as the workflow does. A test that names what a
layout's keys are, as `layouts.test.ts` does of Romak's, still fails for a change that moves one of
them, and deleting a layout leaves the tests that name it by its id: the branch takes those out. The
workflow needs the repository variable `LAYERBENCH_APP_ID` and the secret
`LAYERBENCH_APP_PRIVATE_KEY`, the App's id and private key.

## Community layouts

Community layouts are layouts other people made, accepted into the Library without a deploy. They
live on the `layerbench-data` branch, kept apart from main:

- `community/<id>.json`: one layout, exactly as LayerBench saves it, named by its id, with an author
  and, optionally, a `link` to where it comes from: what `documentLayout` in
  `packages/core/src/layouts/document-layouts.ts` checks a bundled document for.
- `community/index.json`: `{ "layouts": [<id>, …] }`, which
  `.github/workflows/community-index.yml` on that branch writes on every push that changes
  `community/`. It reads only the
  files' names, never their contents, and lists only names that are document ids.

A pull request into `layerbench-data` that adds one file proposes a layout; merging it is the
maintainer's acceptance. **Submit**, beside Save in Analyze, opens one for a signed-in user's custom
layout (`worker/server/submit.ts`, through the sign-in Worker): the page checks the layout as
the Library would, has an id no bundled or community layout has, and is saved; the Worker checks it
again, and, as the GitHub App, creates the branch `submit/<login>/<id>` from `layerbench-data`,
commits `community/<id>.json` to it and opens the pull request, naming the submitter. While that
pull request is open, submitting the layout again commits the new version to it. A layout is at
most 64 KB, and an id the branch already holds is refused. **Propose change**, which Save offers
on a community layout, opens a pull request into the branch from `data/<login>/change/<id>` that
replaces its file (`worker/server/library.ts`).

The app (`apps/web/src/community/community.ts`) reads the index and each
file from `raw.githubusercontent.com` each time the Library opens, with no sign-in: plain files, as
unauthenticated calls to the GitHub API are limited to 60 an hour for each address. GitHub's file
server caches a file for a few minutes, so a layout merged appears within about five. Each file is
checked with `documentLayout` and compiled, and skipped if either fails, and what was read is kept in the browser, so
the Library lists the last ones at once while it reads them again. They are ranked in the category
their keys give them, flagged *community*, and named in links as `community:<id>`; saving one makes
a copy.

`data-branch/` on develop is the branch's starting tree: the workflow, an empty index and a README.
To give the branch that tree, as a new commit on top of what it holds, so nothing in its history is
lost and the push is not forced:

```bash
git fetch origin layerbench-data
git push origin "$(git commit-tree "$(git rev-parse HEAD:data-branch)" -p origin/layerbench-data -m 'Community: start the community layouts')":refs/heads/layerbench-data
```

Run it from a checkout of develop. A change to `data-branch/` is put on the branch by a pull request
into it.

## Bundled corpora

The texts that come with the app are built from `packages/corpora/raw/`: each raw text with its
entry in `sources.json`, which says what it is, its language, its licence and where it comes from.
`pnpm corpora` takes each one's sentences, a line each, in an order that looks random but never
changes, normalizes them, keeps whole sentences up to a megabyte, and writes what the app serves to
`apps/web/public/corpora/`. A new or updated text joins them by pull request, and merging it is the
approval.

1. Put the raw text in `packages/corpora/raw/`, as UTF-8 plain text of at most 10 MB: the same kind
   of text you would paste or upload in **Corpus**. Its language needs a profile in
   `packages/core/src/lang/profiles.ts`; [packages/corpora/README.md](packages/corpora/README.md#adding-a-language)
   says how to add one.
2. Add its entry to `raw/sources.json`, under an id of lower-case words and hyphens: `file`, `name`,
   `language`, `description`, `source` with a link, and `license`, starting `CC0`, `CC BY 4.0`,
   `CC BY-SA 4.0` (with its version) or `Public domain`, since the text is published with the app;
   a text made of many open-source projects lists the SPDX ids of their licences (`MIT, Apache-2.0
   (per project: see CODE-SOURCES.md)`), each one of `MIT`, `Apache-2.0`, `BSD-2-Clause`,
   `BSD-3-Clause`, `ISC`, `Unlicense` or `CC0-1.0`. A source not yet credited goes in the credits at
   the foot of the landing page.
3. `pnpm corpora <id>` builds it. Commit `apps/web/public/corpora/<id>/` and `index.json` with it.
   A code or Markdown text is not downloaded by hand: `pnpm corpora:fetch` and
   `pnpm corpora:extract` make its raw text from the projects `raw/code-sources.json` lists, under
   the rules of [packages/corpora/README.md](packages/corpora/README.md#code-and-markdown-texts).
4. Open the pull request. `pnpm test` checks the entry, and that what the app serves matches it. The
   `corpora` workflow also builds every text again, which must change nothing, and writes a summary
   on its run's page for the review: what the text is, its licence and source, its most frequent
   letters and any letters outside its language, and how the bundled layouts fare on it.

## Develop

```bash
pnpm install
pnpm check        # format and lint
pnpm typecheck
pnpm test
pnpm test:coverage  # the tests again, with the coverage gate below
pnpm dev          # http://localhost:4011
```

### Checks

CI runs `pnpm check`, `pnpm typecheck` and `pnpm build` in one job, and each package's tests in a
job of its own beside it: the tests on a pull request, `test:coverage` on the release pull request and
on a push to main. A pull request into `develop`, the release's included, also runs the end-to-end
checks, `e2e` (see below).
Locally, `pnpm test` runs the workspace test scripts in parallel: the core engine, web app and Worker
suites run side by side (the corpora package has no tests). Each Vitest pool is capped at three
workers; the Worker's suite takes seconds, so for most of the run the command uses six test workers
and leaves headroom on an 8-core laptop. Three full runs
here took 7m32s–8m59s; expect about 8–9 minutes, depending on hardware and background load. This is
the regular suite, not `pnpm test:coverage`.
`test:coverage` runs them under Vitest's v8 coverage, about three times slower, and fails when a
package covers less than 80% of its lines, statements, functions or branches: run it before opening
a pull request that adds code, as the pull request's own checks do not. The gate is per package
(`packages/core`, `apps/web` and `worker`), set in each `vitest.config.ts`, and the thresholds are
not lowered to make a change pass: add tests instead. `src/main.tsx`, the analysis worker's entry,
`src/test`, `e2e`, `shots`, type declarations, test files and config files do not count; in `worker`,
the `.mjs` scripts (tested by `node --test`) do not either, and what runs only inside Cloudflare's
local runtime (miniflare) is counted as not covered, since V8 does not see it. The table of each
file's coverage is printed by `pnpm --filter @layerbench/core test:coverage` (or `@layerbench/web`,
`@layerbench/worker`),
and `coverage/` is git ignored.

A pull request's title is checked too, by the `pr-title` workflow: a Conventional Commits header
with a type and a scope from the lists in [CONTRIBUTING.md](CONTRIBUTING.md#pull-request-titles),
and a pull request into `develop` merges only once it and CI's build and tests have passed, by a squash
([CONTRIBUTING.md](CONTRIBUTING.md#merging)).
`PR_TITLE='fix(library): change enthium' pnpm pr-title` runs the same check on a title here, and fails without one.

To sign in on the dev server, set up the GitHub App first (see
[Setting up sign-in](#setting-up-sign-in)). Then put `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
`SESSION_SECRET` in `apps/web/.env.local`, which git ignores, with a client secret and a session key
of their own rather than the Worker's. `LAYERBENCH_APP_ID` and `LAYERBENCH_APP_PRIVATE_KEY` there
turn on Submit, which opens real pull requests on GitHub. The dev server answers sign-in itself, on
its own origin. Without them the app says sign-in is not set up and saves in the browser only.

`pnpm bench` runs the performance suite, which is skipped by default. `pnpm corpora` rebuilds the
corpus samples from `packages/corpora/raw`; `pnpm corpora:fetch` and `pnpm corpora:extract` make the
raw text of the code and Markdown texts from their projects, and `pnpm corpora:research` measures
other groups of languages against them (`docs/research/code-corpora.md`).

`apps/web/e2e` checks, in a real browser at two phone sizes and a desktop one, the layout of
Analyze, where layouts are edited (nothing wider than the screen, targets a finger can hit, the
board in sight while a key is edited), Compare with its **Swap** and the swipe that does the same, the
Library and the storage dialog on a phone, and that a link to an unsaved layout opens from after the
`#`. CI runs it, with `e2e:chunks` below, on a pull request into `develop`, the release's included
(CONTRIBUTING.md → Releases); run it yourself on a change it checks that goes elsewhere.
Playwright's Chromium is downloaded once:

```bash
pnpm --filter @layerbench/web exec playwright install chromium
pnpm --filter @layerbench/web e2e
```

`pnpm --filter @layerbench/web e2e:chunks` builds the production app and checks its deferred views
and guide pages in a preview, including the loading state, on both phone sizes and desktop.

On a slow network, `PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT=120000` gives the download two minutes
instead of thirty seconds. Playwright's Chromium comes only from `cdn.playwright.dev`, so where that
host is blocked, run the checks on a browser already installed instead: `E2E_CHANNEL=msedge` for
Microsoft Edge, `E2E_CHANNEL=chrome` for Google Chrome, with nothing to download.

`e2e/keymapdb.spec.ts` reads the keymaps of keymapdb.com that keep a keymap-drawer file through
Import, and holds each against the picture keymapdb shows for it
(`docs/research/keymapdb-import.md`). Its files are downloaded at pinned commits into a git-ignored
folder first, and it skips them until then:

```bash
node apps/web/e2e/keymapdb/refresh.ts
pnpm --filter @layerbench/web e2e keymapdb --project=desktop
```

`e2e/cyanophage.spec.ts` holds the cyanophage-like rules to cyanophage's playground: ten layouts
built from the strings his index gives them, on the text LayerBench types, must read what his page
prints, to two decimals. The numbers the page printed are pinned in `e2e/cyanophage/fixture.json`
as reference outputs observed there, not as LayerBench's own measurements; with them pinned, the
test runs offline. It is a project of its own, which runs only when `E2E_CYANOPHAGE=1` is set, so
the checks above leave it out. `CYANOPHAGE_CAPTURE=1` reads his page again and rewrites the
fixture (run on his live page on 2026-11-10, it rewrote the pinned fixture unchanged). What differs
between the two tools and how it is settled is in `docs/research/cyanophage-e2e.md`.

```bash
E2E_CYANOPHAGE=1 pnpm --filter @layerbench/web e2e --project=cyanophage
CYANOPHAGE_CAPTURE=1 pnpm --filter @layerbench/web e2e --project=cyanophage
```

## Deploy

The app is a static site on GitHub Pages, at `https://layerbench.github.io`, published from the
repository `layerbench/layerbench.github.io`. Signing in with GitHub is the one part that needs a
server: the Cloudflare Worker in `worker/`, on a domain of its own.

`pnpm build` writes `apps/web/dist`: hashed assets, the corpus samples, and `404.html`, a copy of the
app that GitHub Pages answers a deep link such as `/analyze` with, so the link opens its view. The
status says 404, which browsers do not mind. Leave `VITE_BASE` unset: the app is served from the
root of its domain. It only needs a value for a copy served from a subdirectory, such as a fork's
GitHub Pages project site.

GitHub Pages sends no headers a site can choose. The content security policy travels as a meta tag
written by `vite.config.ts`, a check at the top of `main.tsx` stands in for `frame-ancestors`, and a
meta tag sets the referrer policy; `Cross-Origin-Opener-Policy` and `X-Content-Type-Options` have no
stand-in. The policy's `connect-src` lets the page talk to its own origin, `api.github.com` and the
sign-in Worker, so the token and the session in the page cannot be sent anywhere but there, and to
`raw.githubusercontent.com`, GitHub's file server for the files it gives an address, which the
community layouts are read from and Import fetches a keymap-drawer file from by its address
(`RAW_ORIGIN` in `src/import/keymap-url.ts`, which the policy reads).

### Publishing the app

`main` is the last release, and publishing one moves it (CONTRIBUTING.md → Releases).
`.github/workflows/ci.yml` builds every push to main and, once the checks pass, pushes the build to
`layerbench/layerbench.github.io`, whose Pages site serves its `main` branch. Pages publishes only
the repository a workflow runs in, hence the push. Each deploy keeps the bundles of the one before:
Pages lets a browser keep a page for ten minutes, and a page asks for the bundles it was built with.
Set up once:

1. Create `layerbench/layerbench.github.io`, public, with a README so that it has a `main` branch.
   In its **Settings** → **Pages**, choose **Deploy from a branch**, `main`, `/ (root)`.
2. Make a deploy key:

   ```bash
   ssh-keygen -t ed25519 -N "" -C "layerbench app deploy" -f lb-deploy
   ```

   Give `layerbench.github.io` the public half, `lb-deploy.pub`, under **Settings** → **Deploy
   keys**, with **Allow write access**.
3. In this repository, **Settings** → **Environments**, create `app`, limited to the `main` branch,
   and give it the private half, `lb-deploy`, as the secret `APP_DEPLOY_KEY`. Delete both files.
4. Add the repository variable `AUTH_ORIGIN`, the sign-in Worker's address (below). A push to main
   fails without it rather than publishing an app that cannot sign in.
5. Short links are disabled by default. Follow the [production activation and rollback
   runbook](worker/README.md#activate-short-links-on-the-production-site) to verify the Worker,
   set `VITE_SNAPSHOT_SHARING_ENABLED`, and force a configuration-only site rebuild.

### Staging

One copy of the app and its Worker, on Cloudflare, to try what is merged on real hosting before it is
released: `https://layerbench-staging.rafaelromao.workers.dev`. Every merge into `develop` is deployed
to it, and any other revision on request. It has whatever was deployed to it last, so the next merge
replaces a branch being tried, and nothing of production waits for it.

To deploy another revision, open [Actions → staging](https://github.com/rafaelromao/layerbench/actions/workflows/staging.yml),
**Run workflow** from `develop`, and give the branch, tag or full commit in **ref**; or:

```bash
gh workflow run staging.yml -f ref=my-branch
```

The run builds the app and its catalog as `site.yml` does, deploys them with the revision's Worker,
and then checks the live site and Worker (`worker/staging-smoke.mjs`). A revision has to be on a
branch or a tag of this repository: a fork's is refused until it is pushed here. Its build holds no
secret, and neither reads nor writes the Actions cache (`cache-mode: none`), which production's build
uses. Wrangler and everything it installs come from the lockfile in `worker/wrangler`. To update it,
change the version in the `package.json` there, run
`pnpm install --dir worker/wrangler --lockfile-only`, and write the new version in the documents'
`pnpm dlx` commands, which name the same one: `staging-workflow.test.ts` lists those left behind.

| Part | On staging |
|---|---|
| App and catalog | Worker `layerbench-staging`, static files; search engines are told not to list it |
| Sign-in and sharing | Worker `layerbench-staging-auth` |
| Short links | D1 database `layerbench-staging-shares`, with the revision's migrations |
| Saved documents | gists of staging's own, "LayerBench staging: …", which production does not read |
| Community layouts | the accepted ones, read from `layerbench-data` as production reads them |
| Submit and Library changes | not set up: they would open pull requests here |
| Analytics, block alert | off |

`worker/staging.mjs` makes the configuration from production's `worker/wrangler.jsonc`, and refuses a
setting it has no rule for, so production's never gains one that staging shares unseen. It is read
from `develop`, whatever is deployed: a branch's own changes to `wrangler.jsonc` or `staging.mjs` are
not on staging until they are merged. Staging uses the same Cloudflare account as production, and so the
same daily quotas ([worker/README.md](worker/README.md#workers-free-release-gate)).

**Set up once:**

1. In Cloudflare, create an API token for this account alone, with write access ("Edit") to
   **Workers Scripts** and **D1**. The first run needs both, to create the Workers and the database.
2. In this repository, **Settings** → **Environments**, create `staging`, limited to the `develop`
   branch, with the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Run the workflow. The first run creates the database, both Workers and the key sessions are sealed
   with.
4. The token can write production's Workers too. Now that staging's exist, put one in its place that
   cannot: an account API token whose Workers access has the scope **Specified Workers**, with
   `layerbench-staging` and `layerbench-staging-auth`, and the role **Editor**
   ([Cloudflare's note](https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/)),
   beside **D1** "Edit". That one still reaches every D1 database of the account, production's short
   links included, which is why the workflow gives the token to no step that runs a branch's code.

**To sign in on staging**, which creating a short link needs, give it a GitHub App of its own: as in
[Setting up sign-in](#setting-up-sign-in), but with the callback URL
`https://layerbench-staging.rafaelromao.workers.dev/`, no repository permission, **Gists** as its only
account permission, and installed nowhere. Production's App can write this repository's contents, so
signing in through it on staging would hand a branch's code a token that can push. Give the `staging`
environment the App's client ID as the variable `STAGING_CLIENT_ID` and a client secret as the secret
`STAGING_CLIENT_SECRET`, and deploy again. Documents are kept in the account of whoever signs in, in
gists of staging's own. The revision deployed names them (`apps/web/src/storage/gist.ts`), so one from
before staging had its own reads and writes production's: use a test account for those.

**To start its database afresh**, for instance after a branch whose migration was dropped, delete it
and deploy again. **To remove staging**, delete the two Workers as well, then the token:

```bash
pnpm dlx wrangler@4.173.1 d1 delete layerbench-staging-shares
pnpm dlx wrangler@4.173.1 delete --name layerbench-staging
pnpm dlx wrangler@4.173.1 delete --name layerbench-staging-auth
```

### Repository settings

`.github/repository.json` is the source for this repository's description, homepage and topics. With
`jq` installed and `gh` authenticated as a repository administrator, apply them with:

```bash
mapfile -t topics < <(jq -r '.topics[] | "--add-topic=\(.)"' .github/repository.json)
gh repo edit rafaelromao/layerbench \
  --description "$(jq -r '.description' .github/repository.json)" \
  --homepage "$(jq -r '.homepage' .github/repository.json)" \
  "${topics[@]}"
```

`--add-topic` does not remove topics. If one is removed from the JSON, remove it from GitHub too,
for example with `gh repo edit rafaelromao/layerbench --remove-topic old-topic`. Upload
`docs/site/assets/img/social-preview.png` separately in **Settings** → **General** → **Social
preview**; GitHub does not expose that image upload through `gh repo edit`.

No other repository in the `layerbench` organization may have a Pages site. It would be served on
the app's origin, where it could read what the app keeps in the browser, the sign-in session
included.

### Releases

`.github/workflows/release-please.yml` keeps a release pull request open: the next version, set in
the `package.json` files, and `CHANGELOG.md`, from the titles of the pull requests merged since the
last release ([CONTRIBUTING.md](CONTRIBUTING.md#releases) has what counts). Merging it tags
`vX.Y.Z`, publishes a GitHub release and moves `main` to the tag, which deploys the app. It opens the
pull request as the GitHub App, with the variable `LAYERBENCH_APP_ID` and the secret
`LAYERBENCH_APP_PRIVATE_KEY` that `site` and `library-edit` use, so its checks run; the App needs to
write the repository's contents and pull requests.

### Setting up sign-in

Sign-in needs a GitHub App of your own and the Worker in `worker/`, whose logic is
`worker/server/github-auth.ts`. It swaps GitHub's sign-in code for tokens, which needs the
app's client secret, and renews them. It also opens Submit's pull requests, as the GitHub App. It
stores nothing: the page keeps the session, sealed with a key only the Worker has, and a submission
goes straight to GitHub. Without the Worker the app still works, saving in the browser only, and
without Submit. Do this once per deployment.

**1. Create the GitHub App.** On GitHub, go to the owner's **Settings** → **Developer settings** →
**GitHub Apps** → **New GitHub App**, and fill in:

| Field | Value |
|---|---|
| GitHub App name | any free name |
| Homepage URL | the app's address, `https://layerbench.github.io/` |
| Callback URL | the app's address, with its trailing slash; add `http://localhost:4011/` to sign in on the dev server |
| Expire user authorization tokens | on (the default) |
| Request user authorization (OAuth) during installation | off |
| Enable Device Flow | off |
| Setup URL | empty |
| Webhook → Active | off |
| Repository permissions → Contents | **Read and write**, for Submit's branch and commit on `rafaelromao/layerbench`; the App is installed there alone |
| Repository permissions → Pull requests | **Read and write**, for Submit's pull request into `layerbench-data` |
| Account permissions → Gists | **Read and write**, where signed-in users' documents are kept |
| Where can this GitHub App be installed? | **Any account**, so anyone can sign in and keep their documents in gists |

Create it. On the page that opens, copy the **Client ID**, and the **App ID** above it. Click
**Generate a new client secret** twice: one for the Worker and one for the dev server, so either can
be revoked alone. Further down, under **Private keys**, click **Generate a private key**: a `.pem`
file downloads, which Submit signs in as the App with.

Then **Install App** → `rafaelromao` → **Only select repositories** → `layerbench`, so Submit can
open pull requests there. An App already installed whose permissions change asks the owner to
accept them: GitHub → **Settings** → **Applications** → **Installed GitHub Apps** → the App →
**Review request**.

**2. Make a session key** for the Worker, the key it seals sessions with, and another for the dev
server:

```bash
openssl rand -base64 32
```

**3. Deploy the Worker.** Put the Client ID in `worker/wrangler.jsonc`; it is public.
Check that `ALLOWED_ORIGINS` there names the app's address. Then, with a Cloudflare account:

```bash
pnpm dlx wrangler@4.173.1 login
pnpm dlx wrangler@4.173.1 deploy -c worker/wrangler.jsonc
pnpm dlx wrangler@4.173.1 secret put GITHUB_CLIENT_SECRET -c worker/wrangler.jsonc
pnpm dlx wrangler@4.173.1 secret put SESSION_SECRET -c worker/wrangler.jsonc
pnpm dlx wrangler@4.173.1 secret put LAYERBENCH_APP_ID -c worker/wrangler.jsonc
pnpm dlx wrangler@4.173.1 secret put LAYERBENCH_APP_PRIVATE_KEY -c worker/wrangler.jsonc < path/to/the-app.private-key.pem
```

`LAYERBENCH_APP_ID` is the App ID, and `LAYERBENCH_APP_PRIVATE_KEY` the private key file, as
downloaded. Without them sign-in works, and Submit says it is not set up. The repository's workflows
act as the App too, with the same two, as the variable and the secret of the same names:

```bash
gh variable set LAYERBENCH_APP_ID --body "<App ID>"
gh secret set LAYERBENCH_APP_PRIVATE_KEY < path/to/the-app.private-key.pem
```

The deploy prints the Worker's address, `https://layerbench-auth.<your subdomain>.workers.dev`. Set
it as the repository variable `AUTH_ORIGIN`, then push, or re-run CI, so the app is built with it.

**4. Check it.** In the deployed app, open **Storage** and **Sign in with GitHub**. Storage should
say it is saving to secret gists in your account. Save a layout and a "LayerBench: saved layouts"
gist appears there. Then open a custom layout with an author in Analyze and **Submit** it: a pull
request into `layerbench-data` opens. Close it if it was only a check.

**To sign everyone out**, give the Worker a new `SESSION_SECRET`: every session sealed with the old
one fails at its next renewal or page load. Revoking the GitHub App's client secret stops renewals
instead, so sessions end as their access tokens expire, within about 8 hours; tokens already issued
stay valid until then.

The Worker answers only the origins in `ALLOWED_ORIGINS`, and its own, and sets its own headers
(`Cache-Control: no-store` among them).

### Landing page

`docs/site` is the landing page: hand-written HTML and CSS with no build step and no JavaScript,
whose own content security policy loads nothing from anywhere else.
`.github/workflows/pages.yml` publishes it at `https://rafaelromao.github.io/layerbench/` whenever a
push changes it, and the header's **About** links there. The dev server serves it at `/about/`,
where its links into the app work too. `apps/web/src/guide/landing.test.ts` holds it to the app:
every link lands on a view, layout, corpus or guide section that exists, and every image is the
file and the shape the page says.

Its screenshots are taken from the running app, in the dark and the light theme, on Playwright's
Chromium, or on Edge or Chrome with `E2E_CHANNEL`:

```bash
E2E_CHANNEL=msedge pnpm --filter @layerbench/web shots
```

The workflow needs this repository's **Settings** → **Pages** → **Source** set to **GitHub
Actions**, and the repository variable `APP_ORIGIN`, the app's address
(`https://layerbench.github.io`). The page links to the app's views by path; the workflow rewrites
those links to name it.

### Social previews and public pages

The same deploy publishes a catalog (`apps/web/src/preview/`, written by `pnpm catalog`): a
generic card at `/preview/default.png`, a 1200 × 630 card for each layout at
`/preview/layout/<key>.png`, one for each unordered pair at `/preview/compare/<key>--<key>.png`, and
a static page for each layout (`/layout/<id>/`) and each ordered pair (`/compare/<a>/<b>/`), which is
the app's own entry document with that page's title, description, canonical and Open Graph and
Twitter tags in its HTML. Both orders of a comparison share one image. `/preview/manifest.json`
says which commits built it and which layouts it publishes: the app's Share offers a public link
only for pages `publishedLayoutPath` and `publishedComparePath` find there (`layouts` and `compares`), and a regular link otherwise. The cards show names,
authors and the base layer, no metrics, and no individual link. The homepage, including every
`/?share=` link, keeps its generic card.

- **IDs.** A public ID is one URL segment, written and read by the one codec in
  `packages/core/src/convention/public-path.ts`, the app's too: `community:<id>` for a community
  layout, and a page is served from the directory of that name. An image file name replaces `:` by
  `~3A`, and in a pair also `-` by `~2D`, so the `--` between two IDs cannot occur in either. A community layout moved
  into the Library keeps its `community:` pages, and any layout removed has none: an alias that leads
  nowhere is dropped, never pointed at another layout.
- **Publication.** `.github/workflows/site.yml` is the only workflow that pushes the site. ci.yml
  calls it with a pushed commit once its checks pass; the `community index` workflow on
  `layerbench-data` starts it on main when it has listed the layouts, and so may a person. One run at
  a time (`site-publish`, never cancelled), each building the whole site from the app and the community data it checked out,
  skipping a build older than what the site has (`app` in the manifest) and one it already has. The
  catalog is written, checked against its budget and served as Pages serves it (`verifyServed`)
  before anything is pushed; a failed run leaves the site as it was, and the next one starts from it.
  The `app` environment must allow `main`, which is the ref every publication runs on. The site's
  repository is read with the job token and keeps no credential (`persist-credentials: false`), and
  the deploy key (`APP_DEPLOY_KEY`) is given to the last step alone, the push, after every step that
  runs code. A step that pushes with a key or a
  token after its job installed dependencies (the site's push, `community-cleanup`'s, and
  `library-edit.yml`'s) runs git with hooks off (`git -c core.hooksPath=/dev/null`). Each GitHub App
  token a workflow makes states the permissions its job needs. `workflow-secrets.test.ts`
  (`packages/core/src/convention`) pins all three rules.
- **Reuse.** An image is drawn again only when its fingerprint changes: the layout's content, the
  template (`TEMPLATE_VERSION`), the renderer (`RENDERER_VERSION`) and the DejaVu Sans file. Pages are
  always rewritten. Unchanged images are byte-identical, so Git stores them once.
- **Measured** (35 layouts, no community layout, `pnpm catalog`, one developer machine): 666 PNGs
  (665 drawn, plus the generic card) and 1,260 pages, 31.0 MB for the catalog (about 47 KB an image),
  42.3 MB for the whole site, 80 s to draw everything and 0.2 s to build it again unchanged. Budgets, in `BUDGET` and `apps/web/scripts/catalog.ts`: 300 MB and 20,000 files and 30 minutes for
  the catalog, 700 MB for the site, against Pages' 1 GB. Pairs grow with the square of the layouts, and
  pages with it: at 150 layouts the catalog is about 570 MB, so past about 100 layouts the catalog
  must go lazy (cards for the pairs asked for, from a list in the manifest) or compare cards must
  share one card per layout.
- **Latency.** A deploy is a push, and Pages publishes in a minute or two; a community change adds
  the index workflow and a build, a few minutes in all. Pages sets `Cache-Control: max-age=600`.
  Social platforms keep a card for far longer, from hours to weeks, and refetch it only when their
  debugger is asked or the card's URL changes: a card changed in place may show the old one on
  a link already shared. Discord shows a layout page's card and the homepage's generic card,
  checked against the published site on 2026-12-17; WhatsApp, Slack and LinkedIn have not been
  checked yet. `docs/research/social-previews.md` keeps the record.

## Implementation and attribution

LayerBench independently implements keyboard-layout analysis methods described in the
[Keyboard Layouts Doc](https://docs.google.com/document/d/1W0jhfqJI2ueJ2FNseR4YAFpNfsUM-_FlREHbpNGmC2o)
and used by cyanophage's [Keyboard Layout Playground](https://cyanophage.github.io/playground.html).

The *cyanophage-like* rule set reproduces selected conventions of the playground so that the two
give comparable numbers. Its Effort is the playground's published per-key weights and scale, with
LayerBench's own changes for layers and thumb presses. The *Layouts Doc* rule set's Effort is the
distance the fingers move, read from the Doc and weighed by Genkey's finger speeds
([its sources and checks](docs/research/finger-work.md)).

LayerBench has its own analysis engine and does not bundle the playground's code or its word lists:
of the playground, it has only the numbers and the layout strings the glossary names, and its
import reads layouts written in the playground's string format. Its Library bundles cyanophage's
own layout, Sunlight, credited to cyanophage as each bundled layout is to its author.

LayerBench's own additions and changes include typing on layers, with one-shots, combos, macros,
adaptive and repeat keys, and the rules that measure them; the Layouts Doc rule set's Effort, made
of the Doc's distances, scissors and stretches; how combos count in Effort, and thumbs, there and in
the trigram rules; the scissor weights; and the bands for Effort, LSB and layer taps, SFB's past the Doc's
table, and those drawn from the Doc's for full and half scissors and one-hand rolls.

LayerBench is an independent project, and is not affiliated with or endorsed by cyanophage.

What is a shared concept, what is cyanophage's, what is LayerBench's implementation and what is its
own addition, and where the rule sets differ from the Doc and the playground, is in the glossary's
[Implementation and attribution](docs/METRICS.md#implementation-and-attribution).

## Licence

The code is under the [MIT licence](LICENSE), which covers LayerBench's own work. The corpus texts,
in `packages/corpora/raw` and in the samples built from them in `apps/web/public/corpora`, keep
their own licences, recorded with their sources in `packages/corpora/raw/sources.json`. What
LayerBench cites or takes from other work for compatibility, such as the Keyboard Layouts Doc's
definitions and thresholds, cyanophage's Effort costs and the numbers the playground printed in
`apps/web/e2e/cyanophage/fixture.json`, and the bundled layouts other authors designed, is credited
to its source, and LayerBench does not relicense it. [NOTICE](NOTICE) lists what the MIT licence does not cover.

<a href="https://github.com/rafaelromao/sandman">
  <img src="https://raw.githubusercontent.com/rafaelromao/sandman/main/assets/badge-built-with-sandman.svg" alt="Built with Sandman" width="154" />
</a>
