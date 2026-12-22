import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The staging Worker, as the `staging` workflow deploys it: the real sign-in and sharing Worker, on
// the configuration `worker/staging.mjs` makes from production's, in Cloudflare's local runtime.
const root = fileURLToPath(new URL('../../../..', import.meta.url));
const SITE = 'https://layerbench-staging.rafaelromao.workers.dev';
const AUTH = 'https://layerbench-staging-auth.rafaelromao.workers.dev';
const DATABASE = '00000000-0000-4000-8000-000000000392';

interface Limit {
  name: string;
  namespace_id: string;
  simple: { limit: number; period: 10 | 60 };
}
interface Config {
  main: string;
  compatibility_date: string;
  ratelimits: Limit[];
  d1_databases: { binding: string; database_id: string; migrations_dir: string }[];
  vars: Record<string, string>;
}

const folder = mkdtempSync(join(tmpdir(), 'layerbench-staging-'));
let runtime: Miniflare;

beforeAll(async () => {
  const handed = join(folder, 'handed');
  mkdirSync(join(handed, 'site'), { recursive: true });
  await build({
    absWorkingDir: root,
    entryPoints: ['worker/auth.ts'],
    outfile: join(handed, 'worker/auth.js'),
    bundle: true,
    format: 'esm',
  });
  execFileSync(process.execPath, [
    join(root, 'worker/staging.mjs'),
    'render',
    DATABASE,
    handed,
    join(folder, 'config'),
  ]);
  const config = JSON.parse(readFileSync(join(folder, 'config/auth.json'), 'utf8')) as Config;
  const [database] = config.d1_databases;
  runtime = new Miniflare({
    modules: true,
    script: readFileSync(config.main, 'utf8'),
    compatibilityDate: config.compatibility_date,
    d1Databases: { [database.binding]: database.database_id },
    ratelimits: Object.fromEntries(config.ratelimits.map(({ name, ...limit }) => [name, limit])),
    bindings: { ...config.vars, SESSION_SECRET: btoa('x'.repeat(32)) },
  });
  const db = await runtime.getD1Database(database.binding);
  const migrations = join(root, 'worker/migrations');
  for (const file of readdirSync(migrations).sort()) {
    const statements = readFileSync(join(migrations, file), 'utf8').trim().split(/\n\n+/);
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
}, 30_000);

afterAll(async () => {
  await runtime?.dispose();
  rmSync(folder, { recursive: true, force: true });
});

const lookUp = (origin: string) =>
  runtime.dispatchFetch(`${AUTH}/api/share/000000`, { headers: { Origin: origin } });

describe('the staging Worker', () => {
  it("answers staging's app about a link its own database does not have", async () => {
    const answer = await lookUp(SITE);

    expect(answer.status).toBe(404);
    expect(await answer.json()).toEqual({ error: 'not-found' });
    expect(answer.headers.get('access-control-allow-origin')).toBe(SITE);
  });

  it("refuses production's app", async () => {
    expect((await lookUp('https://layerbench.github.io')).status).toBe(403);
  });

  it('says sign-in is not set up until staging has a GitHub App of its own', async () => {
    const answer = await runtime.dispatchFetch(`${AUTH}/api/auth/session`, {
      method: 'POST',
      headers: { Origin: SITE, 'Content-Type': 'application/json' },
      body: '{}',
    });

    expect(await answer.json()).toEqual({ available: false, signedIn: false });
  });
});
