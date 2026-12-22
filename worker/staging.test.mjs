import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { authConfig, databaseIdIn, productionConfig, SITE_NAME, siteConfig } from './staging.mjs';

const production = productionConfig();
const given = {
  databaseId: '00000000-0000-4000-8000-000000000392',
  main: '/handed/worker/auth.js',
  migrations: '/handed/migrations',
};

test("the staging Worker keeps production's settings and names nothing of production", () => {
  const staging = authConfig(production, given);

  assert.equal(staging.compatibility_date, production.compatibility_date);
  assert.deepEqual(staging.triggers, production.triggers);
  assert.deepEqual(
    staging.ratelimits.map(({ name, simple }) => ({ name, simple })),
    production.ratelimits.map(({ name, simple }) => ({ name, simple })),
  );
  const text = JSON.stringify(staging);
  const [database] = production.d1_databases;
  for (const theirs of [
    production.name,
    database.database_name,
    database.database_id,
    production.vars.ALLOWED_ORIGINS,
    production.vars.GITHUB_CLIENT_ID,
    ...production.ratelimits.map(({ namespace_id }) => namespace_id),
  ]) {
    assert.ok(theirs);
    assert.ok(!text.includes(`"${theirs}"`), `staging names production's ${theirs}`);
  }
  assert.equal(staging.vars.SHARING_ENABLED, 'true');
  assert.equal(staging.vars.BLOCK_ALERT_MONITOR, 'false');
});

test("neither production's database nor something that is no id is taken for staging's", () => {
  const [{ database_id: theirs }] = production.d1_databases;
  for (const databaseId of [theirs, theirs.toUpperCase(), '', undefined, 'layerbench-shares']) {
    assert.throws(() => authConfig(production, { ...given, databaseId }), /staging database/);
  }
});

test("production's GitHub App is not taken for staging's: it can push to this repository", () => {
  const clientId = production.vars.GITHUB_CLIENT_ID;
  assert.throws(() => authConfig(production, { ...given, clientId }), /GitHub App of its own/);
});

test('a setting production gains is refused by name until staging has a rule for it', () => {
  const [limiter] = production.ratelimits;
  const [database] = production.d1_databases;
  const gained = {
    kv_namespaces: { ...production, kv_namespaces: [{ binding: 'CACHE', id: 'theirs' }] },
    routes: { ...production, routes: ['example.com/*'] },
    'vars.UPSTREAM': { ...production, vars: { ...production.vars, UPSTREAM: 'https://theirs' } },
    'ratelimits.EXTRA': {
      ...production,
      ratelimits: [...production.ratelimits, { ...limiter, name: 'EXTRA' }],
    },
    'd1_databases.OTHER': {
      ...production,
      d1_databases: [database, { ...database, binding: 'OTHER' }],
    },
  };
  for (const [name, changed] of Object.entries(gained)) {
    assert.throws(
      () => authConfig(changed, given),
      (error) => error.message.includes(name) && error.message.includes('worker/staging.mjs'),
      name,
    );
  }
});

test("the app's Worker serves the built site, with the app's 404 page and no binding but it", () => {
  const site = siteConfig(production, { directory: '/handed/site' });

  assert.equal(site.name, SITE_NAME);
  assert.equal(site.compatibility_date, production.compatibility_date);
  assert.deepEqual(site.assets, {
    directory: '/handed/site',
    binding: 'ASSETS',
    not_found_handling: '404-page',
    html_handling: 'auto-trailing-slash',
    run_worker_first: ['/layout/*', '/compare/*'],
  });
  // The script is main's, never the revision's, and goes up alone.
  assert.equal(site.main, join(import.meta.dirname, 'staging-site.mjs'));
  assert.equal(site.find_additional_modules, false);
  for (const theirs of ['vars', 'd1_databases', 'ratelimits', 'triggers']) {
    assert.ok(!(theirs in site), theirs);
  }
});

const run = (args, options) =>
  spawnSync(process.execPath, [join(import.meta.dirname, 'staging.mjs'), ...args], {
    encoding: 'utf8',
    ...options,
  });

/** What the build hands over, in a folder removed when the test ends. */
function handedOver(t) {
  const folder = mkdtempSync(join(tmpdir(), 'layerbench-staging-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, 'handed/site/assets'), { recursive: true });
  writeFileSync(join(folder, 'handed/site/index.html'), '<!doctype html>');
  return { handed: join(folder, 'handed'), out: join(folder, 'config') };
}

test('rendering writes both configurations and keeps search engines off every page', (t) => {
  const { handed, out } = handedOver(t);

  const { status, stderr } = run(['render', given.databaseId, handed, out], {
    env: { ...process.env, STAGING_CLIENT_ID: 'Iv23staging' },
  });

  assert.equal(status, 0, stderr);
  const auth = JSON.parse(readFileSync(join(out, 'auth.json'), 'utf8'));
  assert.equal(auth.main, join(handed, 'worker/auth.js'));
  assert.equal(auth.d1_databases[0].migrations_dir, join(handed, 'migrations'));
  assert.equal(auth.vars.GITHUB_CLIENT_ID, 'Iv23staging');
  const site = JSON.parse(readFileSync(join(out, 'site.json'), 'utf8'));
  assert.equal(site.assets.directory, join(handed, 'site'));
  assert.equal(
    readFileSync(join(handed, 'site/_headers'), 'utf8'),
    '/*\n  X-Robots-Tag: noindex\n',
  );
});

test('a link in what the build handed over stops the deployment before anything is written', (t) => {
  const { handed, out } = handedOver(t);
  symlinkSync('/proc/self/environ', join(handed, 'site/assets/app.js'));

  const { status, stderr } = run(['render', given.databaseId, handed, out]);

  assert.notEqual(status, 0);
  assert.match(stderr, /Neither a file nor a folder: \S+app\.js/);
  assert.ok(!existsSync(out));
});

test("the database is found by staging's name alone, and an unreadable list is no empty one", () => {
  const theirs = { name: 'layerbench-shares', uuid: 'theirs' };
  const ours = { name: 'layerbench-staging-shares', uuid: given.databaseId };

  assert.equal(databaseIdIn(JSON.stringify([theirs, ours])), given.databaseId);
  assert.equal(databaseIdIn(JSON.stringify([theirs])), '');
  assert.throws(() => databaseIdIn(''));
  assert.throws(() => databaseIdIn('{"error":"Authentication error"}'), /list of databases/);
  assert.notEqual(run(['database-id'], { input: '' }).status, 0);
});

test("the workflow is given staging's addresses and database as step outputs", () => {
  assert.equal(
    run(['names']).stdout,
    [
      'site=https://layerbench-staging.rafaelromao.workers.dev',
      'auth=https://layerbench-staging-auth.rafaelromao.workers.dev',
      'database=layerbench-staging-shares',
      '',
    ].join('\n'),
  );
});
