# Snapshot sharing Worker

The sign-in Worker also serves LayerBench's share API: it stores the layouts of an Analyze view or
a Compare pair, never the analysis settings, so a six-character link can stand for them. The public
link is always `https://layerbench.github.io/?share=<id>`; Pages opens it in the browser. Static
aliases, previews, ordinary Pages routes and regular long links do not use D1.

The browser's snapshot sharing feature is separately disabled by default. Set
`VITE_SNAPSHOT_SHARING_ENABLED=true` only in a Pages build after the production Worker has been
deployed and verified on Workers Free. Without that build setting, regular links
continue to work, and no snapshot requests are made.

## Activate short links on the production site

The repository owner performs these steps. The Worker and Pages build have independent
switches; deploying one does not enable the other. Do not enable the frontend before
the Workers Free release gate below has passed.

1. From an up-to-date checkout of `main` at the repository root, verify the Cloudflare
   account and plan in the dashboard. Authenticate Wrangler if necessary
   (`pnpm dlx wrangler@4 login`) and check `pnpm dlx wrangler@4 whoami`.
   Verify the D1 binding in `worker/wrangler.jsonc` points at the intended
   dedicated database. For a new database, follow the provisioning steps below.
   For an existing database, check and apply migrations:

   ```sh
   pnpm dlx wrangler@4 d1 migrations list layerbench-shares --remote -c worker/wrangler.jsonc
   pnpm dlx wrangler@4 d1 migrations apply layerbench-shares --local -c worker/wrangler.jsonc
   pnpm --filter @layerbench/web test src/server/sharing.worker.test.ts
   pnpm dlx wrangler@4 d1 migrations apply layerbench-shares --remote -c worker/wrangler.jsonc
   ```

2. With the Free release gate satisfied and `SHARING_ENABLED: "true"` in the
   Worker configuration, deploy it:

   ```sh
   pnpm dlx wrangler@4 deploy -c worker/wrangler.jsonc
   ```

   Confirm the output shows the expected Worker, database, sharing flag and
   Pages origin. Verify GitHub sign-in still works. Check public resolution using
   an unused, well-formed ID and the actual Worker origin:

   ```sh
   AUTH_ORIGIN=https://layerbench-auth.rafaelromao.workers.dev
   curl -i -H 'Origin: https://layerbench.github.io' "$AUTH_ORIGIN/api/share/000000"
   ```

   Expect HTTP 404 with JSON `{"error":"not-found"}`, the allowed Pages
   origin and `Cache-Control: no-store`. If that ID exists, choose another.
   A 503 or non-API response is not confirmation of readiness.
3. In [the source repository's Actions variables](https://github.com/rafaelromao/layerbench/settings/variables/actions),
   verify `AUTH_ORIGIN` matches the deployed Worker and set the public
   repository variable `VITE_SNAPSHOT_SHARING_ENABLED` to `true`.
   The `site` workflow passes it to Vite at build time; missing or any value
   other than the exact string `true` leaves the frontend disabled. Do not
   place credentials in these variables.
4. After the workflow change is on `main`, open
   [Actions → site](https://github.com/rafaelromao/layerbench/actions/workflows/site.yml),
   select **Run workflow**, choose `main`, check **force_republish**, and run.
   This bypasses only the same-revision skip, not the protection against
   overwriting a newer app. Confirm the build, catalog, push to the site
   repository and its Pages deployment actually succeed. Merely editing
   an Actions variable does not rebuild the app.
5. In a fresh browser session at https://layerbench.github.io, sign in with
   GitHub, open a valid custom layout, use Share and explicitly consent to
   publication. Confirm that a real `/?share=<six-character-id>` link is
   created and opens the expected layout in a separate signed-out session.
   Repeat for Compare with ordered A/B layouts and for image export.
   Verify public aliases and regular links still work. A missing-ID response
   alone does not test creation. Record deployed revisions, results and
   aggregate Workers/D1 usage without recording credentials or private data.
6. To roll back, set the frontend variable to `false` and run the same
   forced publication on `main`. If needed, set `SHARING_ENABLED: "false"`
   and redeploy the Worker, retaining ordinary sign-in and long-link behavior.
   The stored layouts follow one contract, and the Worker keeps no other. The
   owner starts it from a fresh database, created by the steps above; do not
   reset the database as part of routine activation or rollback. Never delete
   unrelated resources or GitHub-stored data.

Track the real production check in #263; the implementation PR or a successful
Worker deploy alone does not complete activation.

## API

- `POST /api/share`, `Content-Type: application/json`, from `ALLOWED_ORIGINS`.
  Send `{ "session": "...", "target": "/analyze?layout=...&share=1", "idempotencyKey": "..." }`.
  `target` is the canonical relative Analyze or Compare layout-sharing URL, including
  any fragment: the layouts (a public reference, or a snapshot of a custom one)
  and the layer each shows, and no other field. Limit: 48 KiB for the target and
  51 KiB for the JSON request. The Worker checks the route, the fields the contract
  allows (one definition, `apps/web/src/url/share-contract.ts`, which the
  browser uses too), canonical order, size and characters, and refuses any other
  field, a repeated or malformed value and an unknown layer. It does not inflate
  layouts, which keeps a create within the Free CPU limit: the browser validates
  their contents before it creates a link (#217) and again when it opens one.
  Targets beyond these limits can still be shared as regular links when the
  browser's URL limits allow.
  Sign in again if the existing session predates the GitHub account ID field.
- Generate the key at explicit publication: `` `${Date.now()}.${crypto.randomUUID()}` ``.
  Keep the exact key and target on retry, including after a lost response and
  across UTC midnight. Keys are valid for 48 hours, with five minutes' future
  clock tolerance. Success returns `{ "id": "Ab43Kd" }` (201; 200 on replay).
  Do not automatically generate a fresh key for a stale or conflicting retry.
- `GET /api/share/<id>` with `credentials: 'omit'` from Pages. Success returns
  `{ "target": "..." }`. IDs are case-sensitive. All responses use `no-store`.
- Inspect `error` in application error responses: 400 `bad-request` or
  `invalid-target`, 401 `sign-in-required`, 403 `forbidden`,
  404 `not-found` (unknown or expired), 409 `key-conflict`,
  429 `account-quota` or `rate-limited`, 503 `blocked` (see Hard block) or
  `unavailable`. Network failures and provider error responses that do not
  match the API are retryable unavailability, never expiry. A link requiring a
  first access write can temporarily fail even when warm links resolve.

## Workers Free release gate

Status: the gate passed on 2026-12-03 (the staging run below), `layerbench-shares` was
provisioned with both migrations, and `wrangler.jsonc` sets `SHARING_ENABLED: "true"` with
its binding, so a deploy of this Worker enables sharing. Staging was removed afterwards. That
run covered the Worker as it was then, not the validator now in this repository, whose CPU on
Workers Free is still to be measured (see Validator CPU below). To
set up another account, or to repeat the check, follow the steps in order; before provisioning
or enabling,
verify in the Cloudflare dashboard that the account hosting `layerbench-auth`
is on **Workers Free**. Check Workers and D1 usage for the whole account,
including other Workers and databases. The account-wide hard caps are
100,000 Worker requests/day, 5 million D1 rows read/day, 100,000 D1 rows
written/day, 500 MB per D1 database and 5 GB total. Verify those limits still
apply in [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
Do not provision or enable on a paid account, upgrade, or add a paid fallback.

1. Create `layerbench-shares` with `pnpm dlx wrangler@4 d1 create layerbench-shares`.
   In `worker/wrangler.jsonc` set a top-level binding with
   the new database ID (not a secret):

   ```json
   "d1_databases": [{
     "binding": "SHARES",
     "database_name": "layerbench-shares",
     "database_id": "<database ID from d1 create>",
     "migrations_dir": "migrations"
   }]
   ```

2. Apply `pnpm dlx wrangler@4 d1 migrations apply layerbench-shares --local -c worker/wrangler.jsonc`,
   then run the workerd test below. Verify the account and database again
   before applying the same migrations with `--remote` to the dedicated database.
3. Deploy the Worker with `SHARING_ENABLED` still `false`. Verify auth and
   ordinary links work; snapshot routes should return `503`. Test the enabled
   API on a separate Worker and database in the verified Free account before
   enabling production, with an isolated OAuth configuration and a Pages test
   origin. Record account/plan, test date, request/CPU metrics, D1 rows and
   database size. Include max-size valid Compare targets, malformed compressed
   bodies, a create and immediate cross-region resolution, retries, quota
   refusal and cleanup. Local workerd proves behavior and measures D1 row work;
   it does not enforce the live Free CPU limit or certify account headroom.
4. Enable `SHARING_ENABLED: "true"` only after those checks pass. Watch
   aggregate Workers and D1 usage and cron outcomes without recording request
   details. Keep Worker request logging and traces disabled for this API.
   Rate limiting uses Cloudflare's ephemeral IP-based counters and a shared
   lookup bucket at each location. It does not store reader identities or
   provide an account-wide request reservation. Rejected requests still count
   toward the Worker request limit. Before enabling, compare peak account
   usage and expected sharing traffic against that limit; retain capacity for
   normal sign-in traffic. If sharing puts that headroom at risk, leave it
   disabled. Distributed abuse or provider limits can affect sign-in as well
   as sharing.
5. Roll back by deploying `SHARING_ENABLED: "false"` (or restoring the previous
   Worker version). This pauses creation, resolution and cleanup. Keep the
   database, including issued-ID markers; removing or replacing it would allow
   ID reassignment. On re-enable the next monthly sweep drains eligible records.

## Budgets and retention

Each UTC day admits at most 10 successful creations per GitHub account and
100 across the database. Active capacity is 2,500 records and 96 MiB of target
bytes, with a lifetime limit of 1 million IDs. Markers retain only the six
characters as a primary key, with no entries in the three partial indexes.
Budget 64 MiB for markers at 64 bytes each and allow additional B-tree and
overflow-page headroom. Check actual D1 database size, including pages once
used by expired records, before release and during rollout. A cold resolution
and its timestamp update must succeed together; only the first access that
UTC day writes. Capacity for first-access writes is 4,000/day.

### Hard block

Sharing is expected to serve a couple of users a day, so reaching any limit shared by all
accounts is treated as abuse or a fault, not as load to ride out. The Worker then records a
block in `snapshot_budget` and refuses **every** creation and resolution with
`503 {"error":"blocked"}` until the owner clears it. Triggers, recorded in `block_reason`:

- `daily-limit`: a creation beyond the 100 per UTC day across all accounts.
- `capacity`: 2,500 active records, 96 MiB of target bytes, or 1 million issued IDs.
- `access-limit`: a first access beyond 4,000 per UTC day.

A single account's 10 creations per day (`429 account-quota`) and the per-location rate
limits (`429 rate-limited`) are not triggers. Pages falls back to ordinary long links, and
auth and the monthly cleanup keep running. To inspect and clear a block after investigating:

```sh
pnpm dlx wrangler@4 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "SELECT blocked_at, block_reason FROM snapshot_budget"
pnpm dlx wrangler@4 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "UPDATE snapshot_budget SET blocked_at = NULL, block_reason = NULL"
```

#### Email alert

The Worker can email the owner once when the block trips. It is optional: with nothing
configured the Worker behaves as without it. The one request whose `UPDATE ... WHERE blocked_at
IS NULL RETURNING` records the block sends the message, after its response (`waitUntil`), so
concurrent requests send at most one email per block, ordinary requests add no D1 writes or CPU,
and a failed send changes neither the response nor the block. The message holds only the reason,
the time and a link to this section.

It needs a domain in the Cloudflare account with Email Routing enabled and a verified
destination address (free on Workers Free). Add a `send_email` binding named `BLOCK_ALERT` to
`wrangler.jsonc`, restricted to the destination, and set both addresses as variables:

```jsonc
"send_email": [{ "name": "BLOCK_ALERT", "destination_address": "owner@example.com" }],
// in "vars":
"BLOCK_ALERT_TO": "owner@example.com",
"BLOCK_ALERT_FROM": "layerbench@your-domain.example"
```

Without such a domain, leave all three unset and check `blocked_at` as above, or choose another
channel. The real-email check on a Workers Free staging Worker is still to be done by the owner:
trip a block with the SQL in the staging run below, read the email, then clear the block.

Reproduce local workerd/D1 metrics from the repo root:

```sh
SHARING_METRICS=1 pnpm --filter @layerbench/web test src/server/sharing.worker.test.ts --reporter=verbose --silent=false
```

Sample D1 `meta.rows_read` / `meta.rows_written` from local workerd: create
15/5; replay 11/0; account refusal 29/0; first access 7/3; warm 2/0; miss 1/0
(every resolution also reads the budget row that carries the block).
One local run (2026-12-09, with the validator in this repository) took 13 ms wall
time for a Compare round trip of a structurally valid 48 KiB target of two padded
blobs (including stubbed OAuth), and 5 ms to store a highly compressible target;
the Worker opens neither.
The workerd scheduled event sweeps 2,500 eligible records carrying large
Compare payloads in five 500-record batches: 15,000 reads and 5,000 reported
writes. For headroom, budget conservatively
eight writes each for successful creation (row, three indexes, counter),
first access (row, index maintenance and counter) and expiry (row, indexes
and counter): at most `100×8 + 4,000×8 + 2,500×8 = 52,800` on a cleanup day.
Allow 45 reads per request, including creation at the account boundary with
all three ID candidates colliding; plus 15,000 for cleanup. At the provider's
100,000-request cap this is under 4.52 million reads. Many requests use less
or no D1 work; this calculation reserves no number of Worker invocations.
D1/Worker failures fail closed. Do not widen these envelopes without rerunning
the measurements and checking account usage.

### Validator CPU, not yet measured on Workers Free

The validator checks a target by its shape alone: `parseShareTarget` in
`apps/web/src/url/share-contract.ts`, on at most 48 KiB, with no inflation. Timed under
Node 22.16 on a development machine (not a Workers isolate), on a maximal 48 KiB Compare
target, over 2,000 calls: median 0.68 ms, 99th percentile at most 1.3 ms; the first call
of a fresh process, the nearest stand-in for a cold isolate, took 4.1 to 4.5 ms in three
runs. That is a share of the 10 ms Free CPU limit worth checking, and it is not a Workers
measurement. Before relying on this validator on Workers Free, repeat the staging check
below with it and read the CPU of creating a near-limit target and of a cold first call.

### Workers Free staging run (2026-12-03)

A record of the checks run on that date, on the Worker as it was then; the validator
above was not part of it. An isolated Worker and D1 database
(`layerbench-auth-staging`, `layerbench-shares-staging`) on a Workers Free account, with
sessions minted under a staging-only `SESSION_SECRET`:

- A 48,980-byte Compare target (two multilayer layouts, 100 rules) was created and resolved
  without credentials (200, about 49 KB). A same-key retry replayed (200, same ID), a
  conflicting target returned 409, ten creations succeeded and the eleventh returned 429
  `account-quota`. An absolute URL, an oversized target and a malformed compressed layout
  returned 400, no session 401 and an unknown ID 404.
- The scheduled sweep expired 2,500 seeded records of about 49 KB each (active 2,511 to 11):
  8 ms CPU, 3.56 s wall time, outcome `ok`. The database was 127 MB after seeding.
- Resolution used 1-2 ms CPU per `wrangler tail`. While the Worker still inflated and
  validated layouts and rules, creating a near-limit target used 11-56 ms CPU (median about
  30 ms), above the documented 10 ms Free limit. After validation of contents moved to the
  browser, eight creations of the same 48,980-byte target used 2-8 ms (median 3 ms).
  This is one location and a few isolates, so it does not certify headroom; the hard block
  and the account-wide usage check are the guards.

Cleanup runs at 03:00 UTC on the first of each month. It clears a payload only
when its last recorded UTC day (creation if never opened) is strictly before
the UTC day 365 days earlier. This preserves links that may be less than 365
days old within the cutoff day. Cleanup is indexed and safe to rerun; it leaves
only the issued ID. A successful access and cleanup serialize in D1. Retention
does not cover copies of long URLs or Cloudflare's normal D1 backup retention.
