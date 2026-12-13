# LayerBench analytics operations

## Private reporting (#304)

Use Node 22.13+ and `pnpm layerbench-analytics --help` at the repository root. For a
short command, in Bash at the repository root:

```sh
layerbench-analytics() { node --experimental-strip-types worker/analytics/cli.ts "$@"; }
```

In [My Profile → API Tokens](https://dash.cloudflare.com/profile/api-tokens) create a custom
token with **Account → D1 → Read** on the LayerBench account only. This permission is
account-wide, not table-specific: protect it even though the CLI only selects aggregates.
Do not reuse the Worker or deployment credentials. Get the account ID and dedicated
`layerbench-analytics` UUID from Workers & Pages → D1 → database → Overview. In a private
shell with command tracing disabled:

```sh
read -rp 'Account ID: ' CF_ACCOUNT_ID
read -rp 'Analytics database UUID: ' CF_ANALYTICS_DATABASE_ID
read -rsp 'D1 read token: ' CF_D1_READ_TOKEN
export CF_ACCOUNT_ID CF_ANALYTICS_DATABASE_ID CF_D1_READ_TOKEN
layerbench-analytics overview --last 30d
layerbench-analytics layouts --last 90d
layerbench-analytics features --last 30d
layerbench-analytics growth --monthly
layerbench-analytics shares --from 2026-12-01 --to 2026-12-07 --site app --format json
(umask 077; set -C; layerbench-analytics export --last 365d > "$HOME/layerbench-$(date -u +%s).csv")
unset CF_D1_READ_TOKEN
```

Keep exports outside the repository. Check exit status before using files. Three parameterized
SELECTs per report (`worker/analytics/cli.ts`), no retries, 15 s each, 366 days and 2,500
output rows maximum. Split large exports into shorter ranges; watch D1 rows read. If the D1
query endpoint rejects Read, confirm the permission and account in the dashboard; do not
escalate to Edit. Check database ID, migrations, daily job and quotas before retrying.

`--site app|landing|both` separates origins. Table, JSON and CSV count estimated events,
never visitors. Overview groups by event; layouts rank opens (custom/community are classes).
Growth groups by UTC month within the selected dates; boundary months can be incomplete.
Missing means no successful reconciliation, not zero. A reconciled empty day means no observed
events, not proof of zero traffic. Throttle markers flag possible undercounts. Optional events
are self-selected. No visitor totals, geography or percentile arithmetic. Use `reliability`,
`languages`, `corpora`, `transfers`, `acquisition` and `performance` for bounded breakdowns.
No report implies data exists before activation. `worker/analytics/reports.sql` has equivalent
manual queries for the private D1 console.
