import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bundledLayout } from '@layerbench/core';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { encodeInline } from '../url/inline.js';
import { encodeRuleSnapshot } from '../url/rule-snapshot.js';

const origin = 'https://layerbench.github.io';
const worker = 'https://worker.example';
const target = '/analyze?corpus=en-general&layout=qwerty&share=1';
const root = fileURLToPath(new URL('../../../..', import.meta.url));
let runtime: Miniflare;

beforeAll(async () => {
  const { outputFiles } = await build({
    absWorkingDir: root,
    stdin: {
      contents: `
        import worker from './worker/auth.ts';
        const upstream = fetch;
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
        export default worker;
      `,
      resolveDir: root,
    },
    bundle: true,
    format: 'esm',
    write: false,
  });
  runtime = new Miniflare({
    modules: true,
    script: outputFiles[0]?.text ?? '',
    compatibilityDate: '2026-06-01',
    d1Databases: ['SHARES'],
    bindings: {
      ALLOWED_ORIGINS: origin,
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: 'secret',
      SESSION_SECRET: btoa('x'.repeat(32)),
      SHARING_ENABLED: 'true',
    },
  });
  const db = await runtime.getD1Database('SHARES');
  const migration = await readFile(`${root}/worker/migrations/0001_snapshots.sql`, 'utf8');
  await db.batch(
    migration
      .trim()
      .split(/\n\n+/)
      .map((statement) => db.prepare(statement)),
  );
}, 30_000);

afterAll(async () => {
  await runtime?.dispose();
});

function post(path: string, body: unknown) {
  return runtime.dispatchFetch(`${worker}${path}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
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
  return post('/api/share', { session, target: destination, idempotencyKey: key });
}

function resolve(id: string) {
  return runtime.dispatchFetch(`${worker}/api/share/${id}`, { headers: { Origin: origin } });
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

it('rejects targets outside the portable contract, including invalid inline contents', async () => {
  const session = await signIn();
  const invalid = [
    `${origin}${target}`,
    '/analyze?corpus=custom%3Aprivate&layout=qwerty&share=1',
    '/analyze?corpus=en-general&layout=qwerty&share=1&text=private',
    '/analyze?corpus=en-general&share=1#layout=inline%3Abogus',
    `${target}#layout=${'x'.repeat(65_536)}`,
  ];
  for (const destination of invalid) expect((await create(session, destination)).status).toBe(400);
  expect((await create('forged')).status).toBe(401);
  expect((await resolve('bad')).status).toBe(400);
});

it('stores a Compare link carrying two inline layouts and custom rules', async () => {
  const fragment = new URLSearchParams({
    b: `inline:${await encodeInline(bundledLayout('colemak')!)}`,
    layout: `inline:${await encodeInline(bundledLayout('qwerty')!)}`,
    rulesSnapshot: encodeRuleSnapshot({ description: 'Test', globals: {}, rules: [] }),
  });
  const destination = `/compare?corpus=en-general&rules=custom%3Atest&share=1#${fragment}`;
  const created = await create(await signIn(), destination);
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(await (await resolve(id)).json()).toEqual({ target: destination });
});

it('atomically replays keys and caps concurrent successful creations by GitHub account', async () => {
  const session = await signIn('oldLogin-74');
  const renamed = await signIn('newLogin-74');
  const key = `${Date.now() - 24 * 60 * 60_000}.${crypto.randomUUID()}`;
  const copies = await Promise.all([create(session, target, key), create(renamed, target, key)]);
  expect(copies.map((response) => response.status).sort()).toEqual([200, 201]);
  const links = await Promise.all(copies.map((response) => response.json()));
  expect(links[0]).toEqual(links[1]);
  const changed = await create(session, `${target}&text=sym`, key);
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
