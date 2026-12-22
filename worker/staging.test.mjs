import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authConfig, productionConfig } from './staging.mjs';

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
