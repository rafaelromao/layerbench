// The staging environment's names, and its Wrangler configurations, made from production's
// (`wrangler.jsonc`) so the two do not drift. The `staging` workflow runs it from `main`, whatever
// revision it deploys; README → Staging. No network and no credential here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SITE_NAME = 'layerbench-staging';
export const AUTH_NAME = 'layerbench-staging-auth';
export const DATABASE_NAME = 'layerbench-staging-shares';
export const SITE_ORIGIN = `https://${SITE_NAME}.rafaelromao.workers.dev`;
export const AUTH_ORIGIN = `https://${AUTH_NAME}.rafaelromao.workers.dev`;

/** Production's configuration. Its comments are lines of their own, which JSON does not take. */
export function productionConfig() {
  const text = readFileSync(resolve(import.meta.dirname, 'wrangler.jsonc'), 'utf8');
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
}

/** The sign-in and sharing Worker's configuration on staging. */
export function authConfig(production, { databaseId, main, migrations, clientId = '' }) {
  return {
    ...production,
    name: AUTH_NAME,
    main,
    // The build bundled it; the deployment uploads it as it is.
    no_bundle: true,
    preview_urls: false,
    // Production's are 2160x and analytics has 2161x and, on its own staging, 2162x.
    ratelimits: production.ratelimits.map((limiter) => ({
      ...limiter,
      namespace_id: String(Number(limiter.namespace_id) + 30),
    })),
    d1_databases: production.d1_databases.map((database) => ({
      ...database,
      database_name: DATABASE_NAME,
      database_id: databaseId,
      migrations_dir: migrations,
    })),
    vars: {
      ...production.vars,
      BLOCK_ALERT_MONITOR: 'false',
      SHARING_ENABLED: 'true',
      ALLOWED_ORIGINS: SITE_ORIGIN,
      GITHUB_CLIENT_ID: clientId,
    },
  };
}

/** Writes the configurations for what the build handed over, in `handed`. */
function render(databaseId, handed, out) {
  mkdirSync(out, { recursive: true });
  const write = (name, config) =>
    writeFileSync(resolve(out, name), `${JSON.stringify(config, null, 2)}\n`);
  write(
    'auth.json',
    authConfig(productionConfig(), {
      databaseId,
      main: resolve(handed, 'worker/auth.js'),
      migrations: resolve(handed, 'migrations'),
      clientId: process.env.STAGING_CLIENT_ID,
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'render' && args.length === 3) render(...args);
  else throw Error('Usage: node worker/staging.mjs render <database id> <handed over> <out>');
}
