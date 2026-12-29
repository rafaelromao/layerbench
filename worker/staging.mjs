// The staging environment's names, and its Wrangler configurations, made from production's
// (`wrangler.jsonc`) so the two do not drift. The `staging` workflow runs it from `develop`, whatever
// revision it deploys; README → Staging. No network and no credential here.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

/**
 * Every setting of production's that staging has a rule for: those `authConfig` replaces, and those
 * that name nothing of production's and are taken as they are. One missing here is refused, so a
 * binding production gains is never shared with staging without a decision.
 */
const KNOWN = {
  '': [
    'name',
    'main',
    'compatibility_date',
    'workers_dev',
    'observability',
    'triggers',
    'ratelimits',
    'd1_databases',
    'vars',
  ],
  'ratelimits.': ['SHARE_LOOKUP_IP', 'SHARE_LOOKUP_SITE', 'SHARE_CREATE_IP'],
  'd1_databases.': ['SHARES'],
  'vars.': ['BLOCK_ALERT_MONITOR', 'SHARING_ENABLED', 'ALLOWED_ORIGINS', 'GITHUB_CLIENT_ID'],
};

function refuseUnknown(production) {
  const found = {
    '': Object.keys(production),
    'ratelimits.': production.ratelimits.map(({ name }) => name),
    'd1_databases.': production.d1_databases.map(({ binding }) => binding),
    'vars.': Object.keys(production.vars),
  };
  for (const [group, names] of Object.entries(found)) {
    const unknown = names.find((name) => !KNOWN[group].includes(name));
    if (unknown)
      throw Error(
        `worker/wrangler.jsonc has ${group}${unknown}, which staging has no rule for: say in worker/staging.mjs what staging uses instead`,
      );
  }
}

const DATABASE_ID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** The sign-in and sharing Worker's configuration on staging. */
export function authConfig(production, { databaseId, main, migrations, clientId = '' }) {
  refuseUnknown(production);
  if (
    !DATABASE_ID.test(databaseId) ||
    production.d1_databases.some(({ database_id }) => database_id === databaseId)
  )
    throw Error(`Not the id of a staging database: ${databaseId}`);
  if (clientId && clientId === production.vars.GITHUB_CLIENT_ID)
    throw Error("STAGING_CLIENT_ID is production's: give staging a GitHub App of its own");
  return {
    ...production,
    name: AUTH_NAME,
    main,
    // The build bundled it; the deployment uploads it as it is, and no other file.
    no_bundle: true,
    find_additional_modules: false,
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

/**
 * The app's Worker: the built site's files, answered as GitHub Pages answers production's. The one
 * script, for the public pages of layouts, keeps their addresses as they are (`staging-site.mjs`).
 */
export function siteConfig(production, { directory }) {
  return {
    name: SITE_NAME,
    main: resolve(import.meta.dirname, 'staging-site.mjs'),
    no_bundle: true,
    find_additional_modules: false,
    compatibility_date: production.compatibility_date,
    workers_dev: true,
    preview_urls: false,
    assets: {
      directory,
      binding: 'ASSETS',
      not_found_handling: '404-page',
      html_handling: 'auto-trailing-slash',
      run_worker_first: ['/layout/*', '/compare/*'],
    },
  };
}

/** Read by Cloudflare from the site's root, and not served: no search engine lists staging. */
const HEADERS = '/*\n  X-Robots-Tag: noindex\n';

/** The database's id in what `wrangler d1 list --json` prints, or an empty string without one. */
export function databaseIdIn(list) {
  const databases = JSON.parse(list);
  if (!Array.isArray(databases)) throw Error('Expected the list of databases');
  return databases.find(({ name }) => name === DATABASE_NAME)?.uuid ?? '';
}

/**
 * Refuses what the build handed over unless it is files and folders alone. The staged revision made
 * it, and Wrangler follows a link when it reads the site: one to a file of the deploying machine
 * would publish it, the token in its environment included.
 */
export function refuseLinks(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) refuseLinks(path);
    else if (!entry.isFile()) throw Error(`Neither a file nor a folder: ${path}`);
  }
}

/** Writes the configurations for what the build handed over, in `handed`. */
function render(databaseId, handed, out) {
  refuseLinks(handed);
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
  const directory = resolve(handed, 'site');
  write('site.json', siteConfig(productionConfig(), { directory }));
  writeFileSync(resolve(directory, '_headers'), HEADERS);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'names' && args.length === 0) {
    // As a workflow step's outputs.
    console.log(`site=${SITE_ORIGIN}\nauth=${AUTH_ORIGIN}\ndatabase=${DATABASE_NAME}`);
  } else if (command === 'database-id' && args.length === 0) {
    console.log(databaseIdIn(readFileSync(0, 'utf8')));
  } else if (command === 'render' && args.length === 3) render(...args);
  else
    throw Error(
      'Usage: node worker/staging.mjs names | database-id < <list> | render <database id> <handed over> <out>',
    );
}
