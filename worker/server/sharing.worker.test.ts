import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { bundledLayout, toCanonicalJson } from '@layerbench/core';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { encodeInline } from '../../apps/web/src/url/inline.js';
import { encodeShareTarget } from '../../apps/web/src/contract/share-contract.js';
import { publishSnapshot } from '../../apps/web/src/url/snapshot-api.js';

const origin = 'https://layerbench.github.io';
const worker = 'https://worker.example';
const target = '/analyze?layout=qwerty&share=1';
const root = fileURLToPath(new URL('../..', import.meta.url));
let runtime: Miniflare;
let bundle = '';
let createdCount = 0;

/** A Compare target of two inline layouts, `targetBytes` long: the Worker never opens them. */
function compareTarget(targetBytes: number) {
  const prefix = '/compare?share=1#b=inline%3A';
  const middle = '&layout=inline%3A';
  const blob = (targetBytes - prefix.length - middle.length) / 2;
  return `${prefix}${'A'.repeat(Math.max(1, Math.floor(blob)))}${middle}${'B'.repeat(
    Math.max(1, Math.ceil(blob)),
  )}`;
}

beforeAll(async () => {
  const { outputFiles } = await build({
    absWorkingDir: root,
    stdin: {
      contents: `
        import worker from './worker/auth.ts';
        const upstream = fetch;
        const random = crypto.getRandomValues.bind(crypto);
        let collisions = 0;
        crypto.getRandomValues = (bytes) => {
          if (bytes.length === 16 && collisions > 0) {
            collisions--;
            return bytes.fill(10);
          }
          return random(bytes);
        };
        let metrics = [];
        const warnings = [];
        console.warn = (...args) => warnings.push(args);
        const errors = [];
        console.error = (...args) => errors.push(args);
        const record = (result) => {
          metrics.push(result.meta);
          return result;
        };
        const statement = (prepared) => ({
          prepared,
          bind: (...values) => statement(prepared.bind(...values)),
          all: async () => record(await prepared.all()),
          first: async () => record(await prepared.all()).results[0] ?? null,
        });
        globalThis.fetch = (url, options) => {
          switch (new URL(url).pathname) {
            case '/login/oauth/access_token':
              return Response.json({ access_token: new URLSearchParams(options.body).get('code') });
            case '/user': {
              const [login, id] = options.headers.Authorization.slice(7).split('-');
              return Response.json({ login, id: id ? Number(id) : undefined });
            }
            case '/repos/rafaelromao/layerbench': return Response.json({ permissions: {} });
            default: return upstream(url, options);
          }
        };
        function observedEnv(env) {
          const db = env.SHARES;
          return {
            ...env,
            SHARES: {
              prepare: (sql) => statement(db.prepare(sql)),
              batch: async (statements) =>
                (await db.batch(statements.map(({ prepared }) => prepared))).map(record),
            },
          };
        }
        export default {
          scheduled(event, env) {
            return worker.scheduled(event, observedEnv(env));
          },
          fetch(request, env) {
            const url = new URL(request.url);
            const testEnv = observedEnv(env);
            switch (url.pathname) {
              case '/_test/warnings':
                return Response.json(warnings.splice(0));
              case '/_test/errors':
                return Response.json(errors.splice(0));
              case '/_test/collisions':
                collisions = Number(url.searchParams.get('attempts'));
                return new Response(null, { status: 204 });
              case '/_test/metrics': {
                const result = Response.json(metrics);
                metrics = [];
                return result;
              }
            }
            if (request.headers.get('X-Test-Disabled')) testEnv.SHARING_ENABLED = 'false';
            const outage = request.headers.get('X-Test-Outage');
            if (outage) testEnv.SHARES.prepare = () => { throw Error(outage); };
            return worker.fetch(request, testEnv);
          }
        };
      `,
      resolveDir: root,
    },
    bundle: true,
    format: 'esm',
    write: false,
  });
  bundle = outputFiles[0]?.text ?? '';
  runtime = new Miniflare({
    modules: true,
    script: bundle,
    compatibilityDate: '2026-06-01',
    unsafeTriggerHandlers: true,
    d1Databases: ['SHARES'],
    ratelimits: {
      SHARE_LOOKUP_IP: { namespace_id: '21601', simple: { limit: 60, period: 60 } },
      SHARE_LOOKUP_SITE: { namespace_id: '21602', simple: { limit: 300, period: 10 } },
      SHARE_CREATE_IP: { namespace_id: '21603', simple: { limit: 60, period: 60 } },
    },
    bindings: {
      BLOCK_ALERT_MONITOR: 'true',
      ALLOWED_ORIGINS: origin,
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: 'secret',
      SESSION_SECRET: btoa('x'.repeat(32)),
      SHARING_ENABLED: 'true',
    },
  });
  const db = await runtime.getD1Database('SHARES');
  for (const file of ['0001_snapshots.sql', '0002_block.sql']) {
    const migration = await readFile(`${root}/worker/migrations/${file}`, 'utf8');
    await db.batch(
      migration
        .trim()
        .split(/\n\n+/)
        .map((statement) => db.prepare(statement)),
    );
  }
}, 30_000);

afterAll(async () => {
  await runtime?.dispose();
});

function post(path: string, body: unknown, ip?: string) {
  return runtime.dispatchFetch(`${worker}${path}`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      ...(ip ? { 'CF-Connecting-IP': ip } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function signIn(code = 'typist-73') {
  const signIn = await post('/api/auth/token', {
    code,
    verifier: 'x'.repeat(43),
    redirectUri: `${origin}/`,
  });
  const { session } = (await signIn.json()) as { session: string };
  return session;
}

function create(
  session: string,
  destination = target,
  key = `${Date.now()}.${crypto.randomUUID()}`,
) {
  // Each creation comes from its own address, so the per-IP limiter does not decide the tests.
  const ip = `198.51.100.${(createdCount++ % 250) + 1}`;
  return post('/api/share', { session, target: destination, idempotencyKey: key }, ip);
}

function resolve(id: string, ip = '192.0.2.10') {
  return runtime.dispatchFetch(`${worker}/api/share/${id}`, {
    headers: { Origin: origin, 'CF-Connecting-IP': ip },
  });
}

function monthlySweep() {
  return runtime.dispatchFetch(`${worker}/cdn-cgi/handler/scheduled?cron=0+3+1+*+*`);
}

async function collectMetrics() {
  const response = await runtime.dispatchFetch(`${worker}/_test/metrics`);
  const rows = (await response.json()) as { rows_read: number; rows_written: number }[];
  return {
    statements: rows.length,
    reads: rows.reduce((sum, row) => sum + row.rows_read, 0),
    writes: rows.reduce((sum, row) => sum + row.rows_written, 0),
  };
}

it('opens a newly created snapshot immediately from Pages without a session', async () => {
  const created = await create(await signIn());
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(id).toMatch(/^[A-Za-z0-9]{6}$/);
  const opened = await resolve(id);
  expect(opened.status).toBe(200);
  expect(opened.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(opened.headers.get('Cache-Control')).toBe('no-store');
  expect(await opened.json()).toEqual({ target });
});

it('accepts the targets the browser writes for custom layouts, through the shortening client', async () => {
  const session = await signIn('contract-481');
  const ref = `inline:${await encodeInline(bundledLayout('qwerty')!)}`;
  const relative = encodeShareTarget({
    route: 'compare',
    a: { ref, layer: 1 },
    b: { ref: 'community:shared-1', layer: 2 },
  });
  const transport: typeof fetch = async (input, init) => {
    const response = await runtime.dispatchFetch(String(input), {
      method: init?.method,
      body: init?.body as string,
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'CF-Connecting-IP': '198.51.100.242',
      },
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'Content-Type': response.headers.get('Content-Type') ?? '' },
    });
  };
  const result = await publishSnapshot(
    worker,
    session,
    relative,
    `${Date.now()}.${crypto.randomUUID()}`,
    transport,
  );
  expect(result.kind).toBe('created');
  if (result.kind !== 'created') return;
  expect(await (await resolve(result.id)).json()).toEqual({ target: relative });
});

it('rejects every target the contract does not write', async () => {
  const session = await signIn();
  const invalid = [
    `${origin}${target}`,
    '/analyze?corpus=en-general&layout=qwerty&share=1',
    '/analyze?layout=qwerty&share=1&text=private',
    '/analyze?layout=qwerty&rules=custom%3Aprivate&share=1',
    '/analyze?layout=qwerty&share=1#unexpected=value',
    '/analyze?layout=custom%3Amine&share=1',
    '/analyze?share=1&layout=qwerty',
    '/analyze/?layout=qwerty&share=1',
    '/analyze?layout=qwerty&layout=colemak&share=1',
    '/analyze?layer=0&layout=qwerty&share=1',
    '/analyze?layer=32&layout=qwerty&share=1',
    '/analyze?b=colemak&layout=qwerty&share=1',
    '/compare?layout=qwerty&share=1',
    '/analyze?share=1#layout=inline%3A%25%25',
    '/analyze?share=1#layout=qwerty',
    '/analyze?layout=qwerty',
    `${target}#layout=${'x'.repeat(65_536)}`,
  ];
  for (const destination of invalid) expect((await create(session, destination)).status).toBe(400);
  expect((await create('forged')).status).toBe(401);
  expect((await resolve('bad')).status).toBe(400);
});

it('leaves layout contents to the browser without inflating or decoding them', async () => {
  const session = await signIn('contents-83');
  const extraLayoutData = deflateSync(
    JSON.stringify({ ...toCanonicalJson(bundledLayout('qwerty')!), corpusText: 'private' }),
  ).toString('base64url');
  const inflated = deflateSync(Buffer.alloc(4 * 1024 * 1024, 0x61)).toString('base64url');
  const unchecked = [
    '/analyze?share=1#layout=inline%3Abogus',
    `/analyze?share=1#layout=inline%3A${extraLayoutData}`,
    `/analyze?share=1#layout=inline%3A${inflated}`,
  ];
  for (const destination of unchecked) {
    const created = await create(session, destination);
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect(await (await resolve(id)).json()).toEqual({ target: destination });
  }
});

it('checks a target by its shape alone: nothing in the Worker inflates a layout', () => {
  expect(bundle).not.toContain('DecompressionStream');
});

it('accepts a structurally valid target of exactly 48 KiB and refuses one byte more', async () => {
  const session = await signIn('bound-84');
  const prefix = '/analyze?share=1#layout=inline%3A';
  const fits = `${prefix}${'A'.repeat(48 * 1024 - prefix.length)}`;
  expect(fits.length).toBe(48 * 1024);
  expect((await create(session, fits)).status).toBe(201);
  expect((await create(session, `${fits}A`)).status).toBe(400);
});

it('stores a near-limit Compare link carrying two inline layouts', async () => {
  const destination = compareTarget(48 * 1024);
  expect(destination.length).toBeGreaterThan(46 * 1024);
  const start = performance.now();
  const created = await create(await signIn(), destination);
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(await (await resolve(id)).json()).toEqual({ target: destination });
  if (process.env.SHARING_METRICS) console.info({ compareRoundTripMs: performance.now() - start });
});

it('stores highly compressible data as it is, in one bounded D1 batch', async () => {
  const session = await signIn('compressed-81');
  const inflated = deflateSync(Buffer.alloc(4 * 1024 * 1024, 0x61)).toString('base64url');
  const destination = `/analyze?share=1#layout=inline%3A${inflated}`;
  await collectMetrics();
  const start = performance.now();
  expect((await create(session, destination)).status).toBe(201);
  expect((await collectMetrics()).statements).toBe(2);
  if (process.env.SHARING_METRICS) console.info({ compressedCreateMs: performance.now() - start });
});

it('atomically replays keys and caps concurrent successful creations by GitHub account', async () => {
  const session = await signIn('oldLogin-74');
  const renamed = await signIn('newLogin-74');
  const key = `${Date.now() - 24 * 60 * 60_000}.${crypto.randomUUID()}`;
  const copies = await Promise.all([create(session, target, key), create(renamed, target, key)]);
  expect(copies.map((response) => response.status).sort()).toEqual([200, 201]);
  const links = await Promise.all(copies.map((response) => response.json()));
  expect(links[0]).toEqual(links[1]);
  const changed = await create(session, '/analyze?layer=1&layout=qwerty&share=1', key);
  expect(changed.status).toBe(409);
  const stale = await create(
    session,
    target,
    `${Date.now() - 3 * 86_400_000}.${crypto.randomUUID()}`,
  );
  expect(stale.status).toBe(400);

  const rest = await Promise.all(Array.from({ length: 12 }, () => create(renamed)));
  expect(rest.filter((response) => response.status === 201)).toHaveLength(9);
  for (const refused of rest.filter((response) => response.status !== 201)) {
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'account-quota' });
  }
  expect((await create(await signIn('other-75'))).status).toBe(201);
  expect((await create(await signIn('legacy'))).status).toBe(401);
});

it('throttles repeated public misses independently of creation', async () => {
  await collectMetrics();
  const statuses = [];
  for (let request = 0; request < 70; request++) {
    statuses.push((await resolve('ABCDEF', '192.0.2.20')).status);
  }
  expect(statuses[0]).toBe(404);
  expect(statuses.at(-1)).toBe(429);
  expect((await collectMetrics()).statements).toBe(
    statuses.filter((status) => status === 404).length,
  );
  expect((await resolve('ABCDEF', '192.0.2.21')).status).toBe(404);
});

it('coalesces concurrent access and keeps a link resolved before the monthly cutoff sweep', async () => {
  const db = await runtime.getD1Database('SHARES');
  const age = Math.floor(Date.now() / 86_400_000);
  await db.batch([
    db
      .prepare(`INSERT INTO snapshots (id, target, created_day) VALUES ('keep00', ?, ?)`)
      .bind(target, age - 366),
    db
      .prepare(`INSERT INTO snapshots (id, target, created_day) VALUES ('gone00', ?, ?)`)
      .bind(target, age - 366),
    db
      .prepare(`INSERT INTO snapshots (id, target, created_day) VALUES ('edge00', ?, ?)`)
      .bind(target, age - 365),
  ]);
  const budget = await db.prepare('SELECT accesses, access_day FROM snapshot_budget').first<{
    accesses: number;
    access_day: number;
  }>();
  const before = budget?.access_day === age ? budget.accesses : 0;
  const opened = await Promise.all(Array.from({ length: 16 }, () => resolve('keep00')));
  expect(opened.every((response) => response.status === 200)).toBe(true);
  expect(await db.prepare('SELECT accesses FROM snapshot_budget').first('accesses')).toBe(
    before + 1,
  );

  const cleanup = await monthlySweep();
  expect(cleanup.ok).toBe(true);
  expect((await resolve('keep00')).status).toBe(200);
  expect((await resolve('edge00')).status).toBe(200);
  expect((await resolve('gone00')).status).toBe(404);
  expect(await db.prepare(`SELECT * FROM snapshots WHERE id = 'gone00'`).first()).toEqual({
    id: 'gone00',
    target: null,
    account_id: null,
    request_key: null,
    created_day: null,
    access_day: null,
  });

  await db.prepare('UPDATE snapshot_budget SET accesses = 4000').run();
  try {
    expect((await resolve('keep00')).status).toBe(200);
    const created = await create(await signIn('cold-76'));
    const { id } = (await created.json()) as { id: string };
    const refused = await resolve(id);
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: 'blocked' });
    expect(await db.prepare('SELECT block_reason FROM snapshot_budget').first('block_reason')).toBe(
      'access-limit',
    );
    // Blocked means every resolution and creation is refused until the owner clears it.
    expect((await resolve('keep00')).status).toBe(503);
    expect((await resolve('ABCDEF')).status).toBe(503);
    expect((await create(await signIn('cold-77'))).status).toBe(503);
  } finally {
    await db
      .prepare('UPDATE snapshot_budget SET accesses = ?, blocked_at = NULL, block_reason = NULL')
      .bind(before + 2)
      .run();
  }
  expect((await resolve('keep00')).status).toBe(200);
});

it('limits D1 work during collision retries without ever reassigning a tombstone', async () => {
  const db = await runtime.getD1Database('SHARES');
  await db.prepare("INSERT INTO snapshots (id) VALUES ('AAAAAA')").run();
  const session = await signIn('collision-77');
  for (let link = 0; link < 9; link++) expect((await create(session)).status).toBe(201);
  await collectMetrics();
  await runtime.dispatchFetch(`${worker}/_test/collisions?attempts=3`);
  expect((await create(session)).status).toBe(503);
  const exhausted = await collectMetrics();
  expect(exhausted.statements).toBe(2);
  expect(exhausted.reads).toBeLessThanOrEqual(45);
  expect(exhausted.writes).toBe(0);
  await runtime.dispatchFetch(`${worker}/_test/collisions?attempts=1`);
  const retried = await create(session);
  expect(retried.status).toBe(201);
  expect(await retried.json()).not.toEqual({ id: 'AAAAAA' });
  expect((await resolve('AAAAAA')).status).toBe(404);
});

it('does no D1 work for disabled sharing, malformed IDs or oversized streamed bodies', async () => {
  await collectMetrics();
  const headers = { Origin: origin, 'X-Test-Disabled': '1' };
  expect((await runtime.dispatchFetch(`${worker}/api/share/AAAAAA`, { headers })).status).toBe(503);
  const auth = await runtime.dispatchFetch(`${worker}/api/auth/session`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: '{}',
  });
  expect(await auth.json()).toMatchObject({ available: true, signedIn: false });
  expect((await resolve('invalid')).status).toBe(400);
  const oversized = await runtime.dispatchFetch(`${worker}/api/share`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: new ReadableStream({
      start(controller) {
        for (let chunk = 0; chunk < 8; chunk++) controller.enqueue(new Uint8Array(8192));
        controller.close();
      },
    }),
    duplex: 'half',
  });
  expect(oversized.status).toBe(400);
  const failed = await runtime.dispatchFetch(`${worker}/api/share/ABCDEF`, {
    headers: { Origin: origin, 'X-Test-Outage': '1' },
  });
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'unavailable' });
  expect(await collectMetrics()).toEqual({ statements: 0, reads: 0, writes: 0 });
});

it('logs why it answers unavailable, without the request’s ID, address or long values', async () => {
  const errors = async () => (await runtime.dispatchFetch(`${worker}/_test/errors`)).json();
  await errors();
  const echoed = `/analyze?share=1#layout=inline%3A${'A'.repeat(40)}`;
  const failed = await runtime.dispatchFetch(`${worker}/api/share/Ab43Kd`, {
    headers: {
      Origin: origin,
      'CF-Connecting-IP': '192.0.2.44',
      'X-Test-Outage': `D1_ERROR: Network connection lost. Ab43Kd 192.0.2.44 ${echoed}`,
    },
  });
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'unavailable' });
  expect(await errors()).toEqual([
    ['layerbench.snapshot.error Error: D1_ERROR: Network connection lost. … … …'],
  ]);
});

const warnings = async () => (await runtime.dispatchFetch(`${worker}/_test/warnings`)).json();

/**
 * Runs a test that sets the budget row, then counts the row again from the links stored, as the
 * triggers keep it, and clears any block: whatever the test set, and the links it made, counted.
 */
async function keepBudget(test: () => Promise<void>) {
  const db = await runtime.getD1Database('SHARES');
  try {
    await test();
  } finally {
    await db
      .prepare(
        `UPDATE snapshot_budget SET create_day = unixepoch() / 86400,
         creates = (SELECT count(*) FROM snapshots
                    WHERE target IS NOT NULL AND created_day = unixepoch() / 86400),
         active = (SELECT count(*) FROM snapshots WHERE target IS NOT NULL),
         blocked_at = NULL, block_reason = NULL`,
      )
      .run();
  }
}

it('keeps the global daily check atomic across different accounts', async () => {
  await warnings();
  const db = await runtime.getD1Database('SHARES');
  await keepBudget(async () => {
    await db
      .prepare('UPDATE snapshot_budget SET create_day = unixepoch() / 86400, creates = 99')
      .run();
    const sessions = await Promise.all([signIn('capacity-78'), signIn('capacity-79')]);
    const responses = await Promise.all(sessions.map((session) => create(session)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 429]);
    expect(await responses.find((response) => response.status === 429)?.json()).toEqual({
      error: 'daily-limit',
    });
    expect(await db.prepare('SELECT creates FROM snapshot_budget').first('creates')).toBe(100);
    expect(await db.prepare('SELECT blocked_at FROM snapshot_budget').first('blocked_at')).toBe(
      null,
    );
    expect(await warnings()).toEqual([['layerbench.snapshot.blocked']]);
  });
});

it('refuses creation for the rest of the UTC day at the daily limit, alerts once, and keeps every link resolving', async () => {
  const db = await runtime.getD1Database('SHARES');
  await keepBudget(async () => {
    // Links made on an earlier day, one opened today and one never opened. The insert trigger
    // counts them, so the day's counter is set after.
    await db.batch([
      db
        .prepare(
          `INSERT INTO snapshots (id, target, created_day, access_day)
           VALUES ('open81', ?, unixepoch() / 86400 - 1, unixepoch() / 86400)`,
        )
        .bind(target),
      db
        .prepare(
          `INSERT INTO snapshots (id, target, created_day) VALUES ('cold81', ?, unixepoch() / 86400 - 1)`,
        )
        .bind(target),
    ]);
    await db
      .prepare('UPDATE snapshot_budget SET create_day = unixepoch() / 86400, creates = 98')
      .run();
    await warnings();

    expect((await create(await signIn('limit-81'))).status).toBe(201);
    expect(await warnings()).toEqual([]);
    // The creation that reaches the day's limit is the one that tells the operator.
    expect((await create(await signIn('limit-82'))).status).toBe(201);
    expect(await warnings()).toEqual([['layerbench.snapshot.blocked']]);

    // A key from yesterday, retried: the page keeps a key for 47 hours, the Worker for 48.
    const late = `${Date.now() - 40 * 60 * 60_000}.${crypto.randomUUID()}`;
    const waiting = await signIn('limit-83');
    await collectMetrics();
    const refused = await create(waiting, target, late);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'daily-limit' });
    expect(await collectMetrics()).toMatchObject({ statements: 2, writes: 0 });
    for (const code of ['limit-84', 'limit-85']) {
      const again = await create(await signIn(code));
      expect(again.status).toBe(429);
      expect(await again.json()).toEqual({ error: 'daily-limit' });
    }
    expect(await warnings()).toEqual([]);

    const opened = await resolve('open81', '192.0.2.81');
    expect(opened.status).toBe(200);
    expect(await opened.json()).toEqual({ target });
    const cold = await resolve('cold81', '192.0.2.81');
    expect(cold.status).toBe(200);
    expect(await cold.json()).toEqual({ target });
    expect((await resolve('ABCDEF', '192.0.2.81')).status).toBe(404);
    expect(await db.prepare('SELECT blocked_at FROM snapshot_budget').first('blocked_at')).toBe(
      null,
    );
    expect(await warnings()).toEqual([]);

    // The next UTC day, by the clock the store reads: the day the counter filled is yesterday.
    // Nothing else is touched: no block to clear, no job to run.
    await db.prepare('UPDATE snapshot_budget SET create_day = create_day - 1').run();
    const retried = await create(waiting, target, late);
    expect(retried.status).toBe(201);
    expect((await create(await signIn('limit-86'))).status).toBe(201);
    expect(await db.prepare('SELECT creates FROM snapshot_budget').first('creates')).toBe(2);
    expect(await db.prepare('SELECT blocked_at FROM snapshot_budget').first('blocked_at')).toBe(
      null,
    );
    expect(await warnings()).toEqual([]);
  });
});

it('stops creation and resolution at capacity, on a full day too, until the owner clears it', async () => {
  const db = await runtime.getD1Database('SHARES');
  await db
    .prepare(
      `INSERT INTO snapshots (id, target, created_day) VALUES ('full82', ?, unixepoch() / 86400 - 1)`,
    )
    .bind(target)
    .run();
  await keepBudget(async () => {
    for (const [creates, accounts] of [
      [0, ['full-87', 'full-88']],
      [100, ['full-89', 'full-90']],
    ] as const) {
      await db
        .prepare(
          `UPDATE snapshot_budget SET active = 2500, create_day = unixepoch() / 86400, creates = ?,
           blocked_at = NULL, block_reason = NULL`,
        )
        .bind(creates)
        .run();
      await warnings();
      const refused = await create(await signIn(accounts[0]));
      expect(refused.status).toBe(503);
      expect(await refused.json()).toEqual({ error: 'blocked' });
      expect(
        await db.prepare('SELECT block_reason FROM snapshot_budget').first('block_reason'),
      ).toBe('capacity');
      expect(await warnings()).toEqual([['layerbench.snapshot.blocked']]);
      const opened = await resolve('full82', '192.0.2.82');
      expect(opened.status).toBe(503);
      expect(await opened.json()).toEqual({ error: 'blocked' });
      expect((await create(await signIn(accounts[1]))).status).toBe(503);
      expect(await warnings()).toEqual([]);
    }
  });
  expect((await resolve('full82', '192.0.2.82')).status).toBe(200);
});

it('lets a daily-limit block left by an earlier version stop nothing, and records capacity over it', async () => {
  const db = await runtime.getD1Database('SHARES');
  await db
    .prepare(
      `INSERT INTO snapshots (id, target, created_day) VALUES ('left91', ?, unixepoch() / 86400 - 1)`,
    )
    .bind(target)
    .run();
  await keepBudget(async () => {
    await db
      .prepare(
        `UPDATE snapshot_budget SET create_day = unixepoch() / 86400, creates = 0,
         blocked_at = unixepoch() - 86400, block_reason = 'daily-limit'`,
      )
      .run();
    await warnings();
    expect((await resolve('left91', '192.0.2.91')).status).toBe(200);
    expect((await create(await signIn('left-91'))).status).toBe(201);
    expect(await warnings()).toEqual([]);

    await db.prepare('UPDATE snapshot_budget SET active = 2500').run();
    const refused = await create(await signIn('left-92'));
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: 'blocked' });
    expect(await db.prepare('SELECT block_reason FROM snapshot_budget').first('block_reason')).toBe(
      'capacity',
    );
    expect(await warnings()).toEqual([['layerbench.snapshot.blocked']]);
    expect((await resolve('left91', '192.0.2.91')).status).toBe(503);
  });
});

it('keeps a block set by hand, with no reason or another one, a stop for creation and resolution', async () => {
  const db = await runtime.getD1Database('SHARES');
  await db
    .prepare(
      `INSERT INTO snapshots (id, target, created_day) VALUES ('hand93', ?, unixepoch() / 86400 - 1)`,
    )
    .bind(target)
    .run();
  await keepBudget(async () => {
    for (const reason of [null, 'manual']) {
      await db
        .prepare('UPDATE snapshot_budget SET blocked_at = unixepoch(), block_reason = ?')
        .bind(reason)
        .run();
      await warnings();
      for (const response of [
        await create(await signIn('hand-93')),
        await resolve('hand93', '192.0.2.93'),
      ]) {
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ error: 'blocked' });
      }
      expect(
        await db.prepare('SELECT block_reason FROM snapshot_budget').first('block_reason'),
      ).toBe(reason);
      expect(await warnings()).toEqual([]);
    }
  });
});

it('drains a full eligible population in five indexed, bounded cleanup batches', async () => {
  const db = await runtime.getD1Database('SHARES');
  const destination = compareTarget(39 * 1024);
  await db
    .prepare(`
    WITH RECURSIVE records(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM records WHERE n < 2500)
    INSERT INTO snapshots (id, target, account_id, request_key, created_day)
    SELECT printf('~%05d', n), ?, n, 'test', unixepoch() / 86400 - 366 FROM records
  `)
    .bind(destination)
    .run();
  await collectMetrics();
  expect((await monthlySweep()).ok).toBe(true);
  const swept = await collectMetrics();
  expect(swept.statements).toBe(5);
  expect(swept.reads).toBeLessThanOrEqual(15_000);
  expect(swept.writes).toBeLessThanOrEqual(20_000);
  if (process.env.SHARING_METRICS) console.info({ swept });
  expect(
    await db
      .prepare(`SELECT count(*) AS n FROM snapshots WHERE id LIKE '~%' AND target IS NULL`)
      .first('n'),
  ).toBe(2500);
  expect((await monthlySweep()).ok).toBe(true);
  expect((await collectMetrics()).writes).toBe(0);
});

it('bounds D1 row reads and writes for creation, replay, quota refusal and resolution', async () => {
  const session = await signIn('metrics-80');
  const destination = compareTarget(48 * 1024);
  await collectMetrics();
  const key = `${Date.now()}.${crypto.randomUUID()}`;
  const saved = await create(session, destination, key);
  expect(saved.status).toBe(201);
  const { id } = (await saved.json()) as { id: string };
  const created = await collectMetrics();
  expect((await create(session, destination, key)).status).toBe(200);
  const replayed = await collectMetrics();
  for (let link = 0; link < 9; link++) expect((await create(session)).status).toBe(201);
  await collectMetrics();
  expect((await create(session)).status).toBe(429);
  const refused = await collectMetrics();
  expect((await resolve(id)).status).toBe(200);
  const cold = await collectMetrics();
  expect((await resolve(id)).status).toBe(200);
  const warm = await collectMetrics();
  expect((await resolve('000000')).status).toBe(404);
  const missed = await collectMetrics();

  expect(created).toMatchObject({ statements: 2 });
  expect(created.writes).toBeLessThanOrEqual(8);
  expect(created.reads).toBeLessThanOrEqual(25);
  expect(replayed).toMatchObject({ statements: 2, writes: 0 });
  expect(replayed.reads).toBeLessThanOrEqual(12);
  expect(refused).toMatchObject({ statements: 2, writes: 0 });
  expect(refused.reads).toBeLessThanOrEqual(32);
  expect(cold).toMatchObject({ statements: 3 });
  expect(cold.reads).toBeLessThanOrEqual(12);
  expect(cold.writes).toBeLessThanOrEqual(5);
  // The snapshot row, and the budget row that carries the block flag.
  expect(warm).toEqual({ statements: 1, reads: 2, writes: 0 });
  expect(missed).toMatchObject({ statements: 1, writes: 0 });
  // Set SHARING_METRICS=1 when refreshing the figures in the operator runbook.
  if (process.env.SHARING_METRICS) console.info({ created, replayed, refused, cold, warm, missed });
});
