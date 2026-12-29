# Snapshot sharing Worker

The sign-in Worker also serves LayerBench's share API: it stores the layouts of an Analyze view or
a Compare pair, never the analysis settings, so a six-character link can stand for them. In
production the public link is always `https://layerbench.github.io/?share=<id>`; Pages opens it in
the browser. Static aliases, previews, ordinary Pages routes and regular long links do not use D1.
On [staging](../README.md#staging) the Worker is another one, with a database of its own, and its
links open there.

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
   (`pnpm dlx wrangler@4.173.1 login`) and check `pnpm dlx wrangler@4.173.1 whoami`.
   Verify the D1 binding in `worker/wrangler.jsonc` points at the intended
   dedicated database. For a new database, follow the provisioning steps below.
   For an existing database, check and apply migrations:

   ```sh
   pnpm dlx wrangler@4.173.1 d1 migrations list layerbench-shares --remote -c worker/wrangler.jsonc
   pnpm dlx wrangler@4.173.1 d1 migrations apply layerbench-shares --local -c worker/wrangler.jsonc
   pnpm --filter @layerbench/worker test server/sharing.worker.test.ts
   pnpm dlx wrangler@4.173.1 d1 migrations apply layerbench-shares --remote -c worker/wrangler.jsonc
   ```

2. With the Free release gate satisfied and `SHARING_ENABLED: "true"` in the
   Worker configuration, deploy it:

   ```sh
   pnpm dlx wrangler@4.173.1 deploy -c worker/wrangler.jsonc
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

A merged PR or a successful Worker deploy alone does not complete activation: record the
result as in [Production check](#production-check-2026-12-13).

## API

- `POST /api/share`, `Content-Type: application/json`, from `ALLOWED_ORIGINS`.
  Send `{ "session": "...", "target": "/analyze?layout=...&share=1", "idempotencyKey": "..." }`.
  `target` is the canonical relative Analyze or Compare layout-sharing URL, including
  any fragment: the layouts (a public reference, or a snapshot of a custom one)
  and the layer each shows, and no other field. Limit: 48 KiB for the target and
  51 KiB for the JSON request. The Worker checks the route, the fields the contract
  allows (one definition, `apps/web/src/contract/share-contract.ts`, which the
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
  `account-quota` and `daily-limit` prove the key made nothing: the Worker looks a key
  up before it counts.
- `GET /api/share/<id>` with `credentials: 'omit'` from Pages. Success returns
  `{ "target": "..." }`. IDs are case-sensitive. All responses use `no-store`.
- Inspect `error` in application error responses: 400 `bad-request` or
  `invalid-target`, 401 `sign-in-required`, 403 `forbidden`,
  404 `not-found` (unknown or expired), 409 `key-conflict`,
  429 `account-quota`, `daily-limit` (see Daily creation limit) or `rate-limited`,
  503 `blocked` (see Hard block) or
  `unavailable`. Network failures and provider error responses that do not
  match the API are retryable unavailability, never expiry. A link requiring a
  first access write can temporarily fail even when warm links resolve.
- An error the Worker catches and answers as `unavailable` leaves one line in Workers
  Logs: `layerbench.snapshot.error`, then the error's name and message, with the link ID,
  the reader's address and any long value replaced. No request is logged. Workers Free
  keeps the line seven days.

## Workers Free release gate

Status: `layerbench-shares` is provisioned with both migrations, and `wrangler.jsonc` sets
`SHARING_ENABLED: "true"` with its binding, so a deploy of this Worker enables sharing. The
gate passed on Workers Free on 2026-12-13, within the limits of the staging run below. To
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

1. Create `layerbench-shares` with `pnpm dlx wrangler@4.173.1 d1 create layerbench-shares`.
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

2. Apply
   `pnpm dlx wrangler@4.173.1 d1 migrations apply layerbench-shares --local -c worker/wrangler.jsonc`,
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
100 across the database; past either, creation is refused until the next UTC day
(see [Daily creation limit](#daily-creation-limit)). Active capacity is 2,500 records and 96 MiB of target
bytes, with a lifetime limit of 1 million IDs. Markers retain only the six
characters as a primary key, with no entries in the three partial indexes.
Budget 64 MiB for markers at 64 bytes each and allow additional B-tree and
overflow-page headroom. Check actual D1 database size, including pages once
used by expired records, before release and during rollout. A cold resolution
and its timestamp update must succeed together; only the first access that
UTC day writes. Capacity for first-access writes is 4,000/day.

Each `snapshots` row holds, besides its `id`: `target`, the share target described under [API](#api)
(the layouts and the layer each shows); `account_id`, the creator's numeric GitHub account ID, read
from the session (no login or token is stored); `request_key`, the idempotency key the browser made
for the request (`<milliseconds>.<UUID>`: the time it was made and a random part); and `created_day`
and `access_day`, UTC days since 1970. `account_id` with `created_day` counts an account's 10
creations a day, and is what the burst query under [Daily creation limit](#daily-creation-limit)
reads. `account_id` with `request_key` answers a retried request with the link it already made,
until the key is 48 hours old. `access_day` is the day of the link's latest successful resolution,
by any reader, written at most once per link per UTC day; it, or `created_day` for a link never
resolved, dates the row for cleanup. So the Worker itself needs a row's `request_key` only until its
key is 48 hours old, and its `account_id` only for its creation day and that time, but keeps both
until the monthly cleanup (03:00 UTC on the 1st) finds the row's date more than 365 days before its
own and sets all five columns to `NULL` together: a link that keeps being opened keeps its creator's
account ID for as long as it does. Only `id` remains, so that it is never issued again.
`GET /api/share/<id>` returns `target` alone, so no reader receives the account ID. A Worker whose
`SHARING_ENABLED` is not `"true"` runs no cleanup (release gate, step 5), so these columns stay past
the cutoff until the first monthly cleanup after sharing is enabled again; a hard block does not
stop the cleanup. Cloudflare's D1 backups keep their copies on Cloudflare's schedule (see the end of
[Workers Free staging run (2026-12-03)](#workers-free-staging-run-2026-12-03)).

### Daily creation limit

A creation beyond the 100 per UTC day across all accounts is refused with
`429 {"error":"daily-limit"}`, and no block is recorded: every link already made keeps
resolving, and the page says the service has reached today's limit of new short links. The
day is D1's (`unixepoch() / 86400`, the clock that dates links): the first creation of the
next UTC day finds the counter on an earlier day and starts it again, with no job and no
manual step. A refusal writes nothing, and the Worker looks a key up before it counts, so a
refused key made nothing and may be sent again the next day while it is fresh.

The block's other reasons do not need resolution to stop at this limit. The 100 creations a
day bound creation's writes and storage growth with or without a block; a resolution's reads
and the Worker's requests are counted per request, which a block never reduced; and a refusal
costs the two statements a blocked creation cost, without its write. What the service stores
and first-access writes keep their hard stop (see [Hard block](#hard-block)), and a request that
meets both `capacity` and the daily limit records the `capacity` block.

The creation that reaches the limit alerts the operator, once per UTC day, through the block's
channel ([Email alert](#email-alert), [Native Cloudflare Monitor](#native-cloudflare-monitor-256));
the refusals after it alert nothing. The monitor's line, `layerbench.snapshot.blocked`, is the
same for both, so the existing monitor keeps firing. To tell them apart, read the budget row: a
hard block has `blocked_at` set; the day's limit leaves it `NULL`, with `creates` at 100 on that
day's `create_day`.

```sh
pnpm dlx wrangler@4.173.1 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "SELECT create_day, creates, blocked_at, block_reason FROM snapshot_budget"
```

To find the accounts behind a burst, count that day's links by account. `<day>` is the alert's
UTC date as days since 1970 (`unixepoch('<YYYY-MM-DD>') / 86400`), or `unixepoch() / 86400` for
today; `create_day` moves on with the next day's first creation. The index on account and day
keeps the reads to the active links. `account_id` is the GitHub account's numeric ID: look an
account up by it, and do not record the IDs or accounts found.

```sh
pnpm dlx wrangler@4.173.1 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "SELECT account_id, count(*) AS links FROM snapshots WHERE account_id IS NOT NULL AND created_day = <day> GROUP BY account_id ORDER BY links DESC"
```

If the investigation finds abuse, stop creation and resolution by hand until it is dealt with,
with a reason other than `daily-limit`, and clear it as under Hard block:

```sh
pnpm dlx wrangler@4.173.1 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "UPDATE snapshot_budget SET blocked_at = unixepoch(), block_reason = 'manual' WHERE singleton = 1 AND (blocked_at IS NULL OR block_reason = 'daily-limit')"
```

Earlier versions recorded a block with reason `daily-limit` here and stopped everything until it
was cleared. This version reads such a row as no stop: links resolve, creation follows the day's
counter, and a `capacity` or `access-limit` trip records over it. If the budget row still shows
`daily-limit` once this version is deployed, look at it as above, then clear it with the command
under Hard block, so the row shows only real stops.

### Hard block

Sharing is expected to serve a couple of users a day, so reaching a limit on what the service
stores, or on first accesses, is treated as abuse or a fault, not as load to ride out. The
Worker then records a block in `snapshot_budget` and refuses **every** creation and resolution
with `503 {"error":"blocked"}` until the owner clears it. Triggers, recorded in `block_reason`:

- `capacity`: 2,500 active records, 96 MiB of target bytes, or 1 million issued IDs.
- `access-limit`: a first access beyond 4,000 per UTC day.

A block set by hand, with any other reason or none, stops the same way. The day's 100
creations across all accounts (`429 daily-limit`, see [Daily creation
limit](#daily-creation-limit)), a single account's 10 creations per day (`429 account-quota`)
and the per-location rate limits (`429 rate-limited`) are not triggers. Pages falls back to
ordinary long links, and auth and the monthly cleanup keep running. To inspect and clear a block
after investigating:

```sh
pnpm dlx wrangler@4.173.1 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "SELECT blocked_at, block_reason FROM snapshot_budget"
pnpm dlx wrangler@4.173.1 d1 execute layerbench-shares --remote -c worker/wrangler.jsonc \
  --command "UPDATE snapshot_budget SET blocked_at = NULL, block_reason = NULL"
```

#### Email alert

The Worker can email the owner once when the block trips, and once a UTC day when creation
reaches the day's limit. It is optional: with nothing configured the Worker behaves as without
it. The one request whose `UPDATE ... RETURNING` records the block sends the message, as does
the one creation that leaves the day's count at 100 (a creation is one transaction, so only one
can), after its response (`waitUntil`). So concurrent requests send at most one email per block
or per day, ordinary requests add no D1 writes or CPU, and a failed send changes neither the
response nor the block. The message holds only the reason, the time and a link to this section
or to [Daily creation limit](#daily-creation-limit).

Direct mail requires a `send_email` binding named `BLOCK_ALERT` restricted to `BLOCK_ALERT_TO`
(a verified destination) and `BLOCK_ALERT_FROM` on a sending or routing domain. Production
uses the native signal below instead. Inspect the budget row manually until delivery is verified.

#### Native Cloudflare Monitor (#256)

Without a sender domain, use [Cloudflare Monitors](https://developers.cloudflare.com/notifications/monitors/)
for email delivery. `worker/wrangler.jsonc` sets `BLOCK_ALERT_MONITOR` to `"true"` in
`vars` and uses this top-level setting:

```jsonc
"observability": {
  "logs": { "enabled": true, "invocation_logs": false, "head_sampling_rate": 1 },
  "traces": { "enabled": false }
}
```

This replaces the direct send with one fixed warning on the transition, and on the creation
that reaches the day's limit. In **Observability →
Alerts → Monitors**, create an account-level threshold monitor on **Workers Logs**. Count rows
where `scriptName` equals `layerbench-auth` and `message` equals
`layerbench.snapshot.blocked`. Trigger above zero over 15 minutes, evaluate automatically,
and set repeats to one hour. Select email and include the [hard-block runbook](#hard-block)
in the description. Check D1 as under [Daily creation limit](#daily-creation-limit): a block
has its reason and UTC time; the day's limit records no block and ends at 00:00 UTC. Recovery
notifications only mean the event aged out of the window; a block persists. Nearby transitions
may be grouped, and sampling or ingestion limits can miss events.

#### Production rollout (2026-12-13)

The owner chose native notifications and a direct rollout, deferring the #293 CPU check.
Deployed `a16f3649` plus #256 to `layerbench-auth` (version
`7b74f667-9c72-45d1-8914-a840bb66dffc`). Verified the layout-only validator, warning marker,
logs enabled with invocation logs and traces off, existing bindings and monthly schedule.
No pending migrations. Anonymous unknown and malformed IDs returned 404 and 400 with
`no-store` and the Pages origin. Verified the enabled Cloudflare monitor via `cf alerting
policies list`: both filters above, one-minute evaluation, 15-minute window, threshold > 0,
one-hour repeat and one email destination. Cloudflare recorded one `cf alerting policies test`
email at 12:14 UTC and the owner confirmed receipt. This verifies the delivery channel.
Local workerd/D1 tests confirmed one warning across concurrent and repeated requests.
No production block was forced, so the live transition-to-email path remains unverified.
That version was replaced the same day: see [Production check](#production-check-2026-12-13).

#### Optional isolated block-alert rehearsal

For a future rehearsal, use `layerbench-auth-staging` in a separate monitor and copy the
observability and monitor settings above. Only run after the owner authorizes the isolated Workers Free
environment from #293. Use a disposable D1 database separate from production and from CPU test
fixtures; keep the local staging config under the ignored `worker/.wrangler/` directory and retain
the authorized staging Worker, D1, origin, rate-limit namespaces, and secrets. Do not use
`worker/wrangler.jsonc` for any staging mutation. Set `STAGING_DB` locally to the exact
authorized staging database name; the commands below use it without exposing an ID.

1. Before deploying or executing remote SQL, verify the Cloudflare account, Free plan, exact
   staging Worker and D1 names, allowed origin, and approved test budget. Confirm the staging
   database is disposable, unblocked, and contains no real user data. If #293 did not provision
   a separate disposable database, create one only after owner approval:

   ```sh
   pnpm dlx wrangler@4.173.1 d1 create "$STAGING_DB"
   ```

   Put the returned database ID only in the ignored staging config. Verify that config points to
   this D1, apply migrations locally, run the affected tests, then re-verify the account and
   binding before applying migrations remotely:

   ```sh
   pnpm dlx wrangler@4.173.1 d1 migrations apply "$STAGING_DB" --local \
     -c worker/.wrangler/wrangler.block-alert.staging.jsonc
   pnpm --filter @layerbench/worker test server/sharing.worker.test.ts server/block-alert.test.ts
   pnpm dlx wrangler@4.173.1 d1 migrations apply "$STAGING_DB" --remote \
     -c worker/.wrangler/wrangler.block-alert.staging.jsonc
   ```

   Add the monitor settings above to the authorized staging config, then deploy only that
   config:

   ```sh
   pnpm dlx wrangler@4.173.1 deploy -c worker/.wrangler/wrangler.block-alert.staging.jsonc
   ```

   Confirm the deployment output names the authorized staging Worker and database. Verify the
   binding and variables locally without logging address values.
2. Create one ordinary test link for `/analyze?layout=qwerty&share=1` through the staging Worker
   using a synthetic staging session. Keep its six-character ID locally for the blocked and
   recovery resolution checks. Then save a sanitized baseline from the staging database:

   ```sh
   pnpm dlx wrangler@4.173.1 d1 execute "$STAGING_DB" --remote \
     -c worker/.wrangler/wrangler.block-alert.staging.jsonc \
     --command "SELECT active, create_day, creates, blocked_at, block_reason FROM snapshot_budget WHERE singleton = 1"
   ```

   Continue only when exactly one row is returned and `blocked_at` is `NULL`. Record the numeric
   baseline locally; do not record addresses, credentials, session tokens, or request payloads.
3. On this disposable database only, seed the active-record count at its limit so a normal
   request crosses the real capacity gate (the day's creation limit records no block). Never set
   `blocked_at` directly; that bypasses `tripBlock` and cannot exercise notification delivery:

   ```sh
   pnpm dlx wrangler@4.173.1 d1 execute "$STAGING_DB" --remote \
     -c worker/.wrangler/wrangler.block-alert.staging.jsonc \
     --command "UPDATE snapshot_budget SET active = 2500 WHERE singleton = 1 AND blocked_at IS NULL"
   ```

   Re-read the row and confirm `active` is `2500` and the block is still unset before sending
   requests. Stop if the result is not exact.
4. Send four concurrent authenticated, layout-only requests using the staging-only test account
   below its personal quota, the canonical target above, and four fresh idempotency keys. Stay
   within the staging rate limits. The request shape and bounded synthetic concurrency are covered
   locally by `signIn`/`create` in `worker/server/sharing.worker.test.ts`; those helpers stub
   GitHub. Use only an isolated staging secret for remote synthetic sessions. Confirm the Worker responses
   and persisted row show `503 blocked` and `capacity`; then confirm further create and anonymous
   resolve requests (including the saved link) also return `503 blocked`. Never send production
   user data.
5. The owner checks the approved mailbox, including spam, and confirms exactly one message for the
   transition despite concurrent and repeated blocked requests (count firing alerts separately
   from recovery notices). Check the runbook link and compare the alert window with the D1 time;
   confirm no layout, user ID, IP, or token appears. Record only sanitized
   confirmation and time.
6. Restore the saved count and clear the block on this disposable database only (substitute the
   baseline value and the exact `blocked_at` timestamp from step 4):

   ```sh
   pnpm dlx wrangler@4.173.1 d1 execute "$STAGING_DB" --remote \
     -c worker/.wrangler/wrangler.block-alert.staging.jsonc \
     --command "UPDATE snapshot_budget SET active = <baseline-active>, blocked_at = NULL, block_reason = NULL WHERE singleton = 1 AND active = 2500 AND block_reason = 'capacity' AND blocked_at = <observed-blocked-at>"
   ```

   Re-read the row and verify the counters match the saved baseline and the block is clear. Verify
   a fresh synthetic create and anonymous resolution succeed again. Do not clear a production
   block.

The day's creation limit alerts through the same channel. To rehearse it instead, seed today's
counter one short (`create_day = unixepoch() / 86400, creates = 99`), send one creation, and
expect `201`, no block and one message; then a further creation answers `429 daily-limit` and
sends none. It records no block, so restore the counter by itself (substitute the baseline):

```sh
pnpm dlx wrangler@4.173.1 d1 execute "$STAGING_DB" --remote \
  -c worker/.wrangler/wrangler.block-alert.staging.jsonc \
  --command "UPDATE snapshot_budget SET create_day = <baseline-create-day>, creates = <baseline-creates> WHERE singleton = 1 AND blocked_at IS NULL AND creates = 100"
```

Record the tested SHA, date, sanitized Free-plan confirmation, staging identities (names only),
receipt count and block/recovery results. A provider log does not prove receipt.

### Local sharing metrics

Reproduce local workerd/D1 metrics from the repo root:

```sh
SHARING_METRICS=1 pnpm --filter @layerbench/worker test server/sharing.worker.test.ts --reporter=verbose --silent=false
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

### Staging check

The checks here, and the rehearsal above, run on Workers made by hand for them, not on the
[staging environment](../README.md#staging), whose Worker is `layerbench-staging-auth`: they block
sharing, fill quotas and seed rows, which would be in the way of a branch being tried there.

[`staging-check.mjs`](staging-check.mjs) runs the behaviour checks against an isolated
Worker; its header says how to call it. Give that Worker its own name, D1 database,
rate-limit namespaces and `SESSION_SECRET`, a test origin in `ALLOWED_ORIGINS`, no OAuth
client, and `observability` off, in a config under the ignored `worker/.wrangler/`
directory. Apply the migrations, deploy with `--var SHARING_ENABLED:true`, and read CPU
while the checks run:

```sh
pnpm dlx wrangler@4.173.1 tail <staging Worker> --format json |
  jq -c '[.event.request.method, .event.response.status, .cpuTime]'
```

Read only those fields: a tail event also carries the request. A tail stops reporting after
a new deployment, so start it again after each one. For `blocked`, set `blocked_at` and
`block_reason` (`capacity`; a `daily-limit` row stops nothing) in the staging
`snapshot_budget`, then clear them. Finish with
`SHARING_ENABLED` `false`, which `disabled` checks.

### Workers Free staging run (2026-12-13)

`e55fcfae` with the CPU fix below, on an isolated Worker and D1 database
(`layerbench-bench-293`), synthetic layouts and sessions only. The account had no Workers
Paid subscription.

Before the fix, the first create of a 49,151-byte Compare target used 14 ms CPU, above the
10 ms Free limit (it still answered 201). The Worker form-encoded and re-parsed the inline
layouts to check their canonical spelling, and sent the target to D1 in both statements of
the creation batch. It does neither now.

| Request, after the fix | Samples | CPU ms: min / median / max |
|---|---|---|
| First near-limit create after a deployment | 6 | 3 / 4.5 / 7 |
| Later near-limit create | 7 | 1 / 2 / 4 |
| Small, mixed or exactly 48 KiB create | 4 | 1 / 1 / 1 |
| Anonymous resolution | 3 | 1 / 1 / 1 |
| Replay and conflict | 2 | 1 / 1.5 / 2 |
| Invalid target, no session, unknown ID, account quota | 5 | 0 / 1 / 3 |
| Hard block, create and resolve | 2 | 1 / 1 / 1 |

Deployment reported 20 ms startup CPU (limit 1 s). Behaviour passed: 201, immediate
anonymous 200 with the exact target, `no-store` and CORS; replay 200 with the same ID; 409;
400 for one byte over 48 KiB, an unsupported or repeated field, another field order, an
absolute URL and a bad escape; 401; 404; 429 `account-quota` after ten; 503 `blocked`; and
503 `unavailable` with sharing disabled. The browser, not the Worker, refuses a malformed
layout snapshot, which the local tests cover.

That day the whole account served a few hundred Worker requests (limit 100,000) with no
failed invocation status, and the production database was 57 KB. The staging database held
2.5 MB.
The staging Worker is left deployed with sharing disabled, and its database is kept.

Limits of this run:

- A cold isolate is not proven: another request can reach the Worker right after a
  deployment, so a first create may have found it started.
- All requests reached one location, so cross-region resolution is unverified.
- Six first creates support no percentile and certify no headroom.
- The cleanup sweep was not repeated on the provider: it has not changed since 2026-12-03,
  and local workerd still measures 15,000 reads and 5,000 writes.
- `429 rate-limited` is covered by the local tests only.

### Production check (2026-12-13)

`ea3cbb42`, the revision with the CPU fix, deployed to `layerbench-auth` as version
`e08d6a83-7df9-4777-9963-38ded88df286`, after the staging run above. The version before it,
`7b74f667-9c72-45d1-8914-a840bb66dffc`, has the slow near-limit create. No pending migration,
no block, the same bindings. `AUTH_ORIGIN` named this Worker, `VITE_SNAPSHOT_SHARING_ENABLED`
was `true`, and the published manifest named `ea3cbb42`. Sharing had been enabled before the
gate passed, by the direct rollout under Hard block.

- [Release CI](https://github.com/rafaelromao/layerbench/actions/runs/49117588941) on
  `2b013469`, the 0.4.0 release head with `ea3cbb42`: build, core and web tests, E2E with
  the chunk check.
- Anonymous API: unknown ID 404 and malformed ID 400, both `no-store` with the Pages origin;
  another origin 403; preflight 204.
- Public pages, signed out: the home page, a bundled and a community layout, and a Compare in
  both orders had their metadata and PNG images, redirected without the slash, and kept the
  view on reload, back and forward. Share on unchanged bundled layouts copied their public
  address, whatever the analysis settings, with no sharing API call.
- Signed in, on this version: a Compare of two synthetic custom layouts (46,281 bytes, layers
  1 and 2) was created (201, 6 ms CPU), then opened signed out and reloaded with both.
  Resolving it used 3 ms. The request that, by its time, exchanged the sign-in code used 9 ms:
  one sample, on code this work did not touch, and close to the limit.
- Signed in, on the version before, which has the same contract: Analyze and Compare each
  created one link, Share and Export reused it with preview and download, and it opened signed
  out after a reload. These were not repeated on this version.
- One unexplained failure: a link created at 14:45:16 UTC on this version answered `503`
  `unavailable` to anonymous opens from 14:45:25 to at least 14:45:46, and opened at 14:46:29.
  D1 analytics show no query for the failed opens, no hard block was set and Cloudflare listed
  no incident. The cause is unknown, as the Worker discards the exception. Production had no
  other `503` in the seven days before, and this deployment did not change resolution.

Rollback: the Worker's `SHARING_ENABLED: "false"` was exercised in staging. A local build with
`VITE_SNAPSHOT_SHARING_ENABLED=false` kept the regular link, offered no short link and called
no sharing API. No rollback was rehearsed in production.

### Workers Free staging run (2026-12-03)

A record of the checks run on that date, on the Worker as it was then, before the
shape-only validator. An isolated Worker and D1 database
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
