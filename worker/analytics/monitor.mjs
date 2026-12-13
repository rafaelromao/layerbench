// Read-only. No request body, provider error text or credentials in output.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function usage(env, request = fetch, now = Date.now()) {
  const account = env.CF_ACCOUNT_ID,
    token = env.CF_ANALYTICS_TOKEN;
  if (!/^[a-f0-9]{32}$/i.test(account) || !token) throw Error('Missing account or read token');
  const date = (offset) => new Date(now - offset * 86400000).toISOString().slice(0, 10);
  const query = readFileSync(new URL('usage.graphql', import.meta.url), 'utf8');
  const response = await request('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { account, from: date(6), to: date(0) } }),
  });
  if (response.status !== 200) throw Error('Provider unavailable');
  const body = await response.json();
  if (body.errors?.length || body.data.viewer.accounts.length !== 1)
    throw Error('Invalid response');
  const data = body.data.viewer.accounts[0];
  const rows = [];
  for (let i = 6; i >= 0; i--) {
    const day = date(i);
    const group = (groups) => groups.find((row) => row.dimensions.date === day)?.sum;
    const workers = group(data.workersInvocationsAdaptive),
      d1 = group(data.d1AnalyticsAdaptiveGroups);
    const values = [workers?.requests, workers?.errors, d1?.rowsRead, d1?.rowsWritten];
    if (values.some((v) => v !== undefined && (!Number.isFinite(v) || v < 0)))
      throw Error('Invalid metric');
    const [requests, errors, reads, writes] = values;
    const alert = requests >= 50000 || errors > 0 || reads >= 2500000 || writes >= 50000;
    rows.push({
      day,
      requests,
      errors,
      reads,
      writes,
      status: alert ? 'review' : values.includes(undefined) ? 'unknown' : 'ok',
    });
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const rows = await usage(process.env);
    console.table(rows);
    if (rows.some((r) => r.status !== 'ok')) process.exitCode = 2;
  } catch {
    console.error(
      'Usage unavailable. Check CF_ACCOUNT_ID, Account Analytics Read, network and API access.',
    );
    process.exitCode = 1;
  }
}
