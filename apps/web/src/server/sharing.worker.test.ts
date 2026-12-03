import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';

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
            case '/login/oauth/access_token': return Response.json({ access_token: 'test-access' });
            case '/user': return Response.json({ login: 'typist', id: 73 });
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

it('opens a newly created snapshot immediately from Pages without a session', async () => {
  const signIn = await post('/api/auth/token', {
    code: 'test',
    verifier: 'x'.repeat(43),
    redirectUri: `${origin}/`,
  });
  const { session } = (await signIn.json()) as { session: string };
  const created = await post('/api/share', {
    session,
    target,
    idempotencyKey: `${Date.now()}.${crypto.randomUUID()}`,
  });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(id).toMatch(/^[A-Za-z0-9]{6}$/);
  const opened = await runtime.dispatchFetch(`${worker}/api/share/${id}`, {
    headers: { Origin: origin },
  });
  expect(opened.status).toBe(200);
  expect(opened.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(opened.headers.get('Cache-Control')).toBe('no-store');
  expect(await opened.json()).toEqual({ target });
});
