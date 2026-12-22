// Checks staging as it is served, after a deployment: the site has the revision deployed and stays
// out of search engines, and its Worker answers it and nobody else. It reads, and writes nothing;
// `staging-check.mjs` is the longer check of sharing, which creates links.
//
//   node worker/staging-smoke.mjs <revision> [<site address> <Worker address>]
//
// The addresses are for a copy running locally. What the pages and the Worker must name is
// staging's own origins either way.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { AUTH_ORIGIN, productionConfig, SITE_ORIGIN } from './staging.mjs';

async function ask(address, status, options) {
  let response;
  try {
    response = await fetch(address, {
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
      ...options,
    });
  } catch (error) {
    throw Error(`${address} did not answer: ${error.cause?.message ?? error.message}`);
  }
  assert.equal(response.status, status, `${address} answered ${response.status}, not ${status}`);
  return { headers: response.headers, text: await response.text() };
}

async function page(address, status = 200) {
  const { headers, text } = await ask(address, status);
  assert.equal(headers.get('x-robots-tag'), 'noindex', `No noindex on ${address}`);
  const policy = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(text)?.[1];
  assert.ok(policy, `${address} is not a page of the app${status === 404 ? ', the 404 page' : ''}`);
  const connect = /connect-src ([^;]*)/.exec(policy)?.[1].split(' ') ?? [];
  assert.ok(connect.includes(AUTH_ORIGIN), `The policy of ${address} does not name ${AUTH_ORIGIN}`);
}

async function check({ revision, site, auth }) {
  const manifest = JSON.parse((await ask(`${site}/preview/manifest.json`, 200)).text);
  assert.equal(manifest.app, revision, `The site has revision ${manifest.app}, not ${revision}`);
  await page(`${site}/`);
  await page(`${site}/analyze/`);
  await page(`${site}/no-such-page`, 404);
  // A colon in the address, which not every host serves alike.
  const community = manifest.layouts.find((id) => id.startsWith('community:'));
  if (community) await page(`${site}/layout/${community}/`);

  const link = `${auth}/api/share/000000`;
  const unknown = await ask(link, 404, { headers: { Origin: SITE_ORIGIN } });
  assert.deepEqual(JSON.parse(unknown.text), { error: 'not-found' }, `${link} answered otherwise`);
  assert.equal(
    unknown.headers.get('access-control-allow-origin'),
    SITE_ORIGIN,
    `${link} does not answer staging's origin`,
  );
  await ask(link, 403, { headers: { Origin: productionConfig().vars.ALLOWED_ORIGINS } });

  const session = await ask(`${auth}/api/auth/session`, 200, {
    method: 'POST',
    headers: { Origin: SITE_ORIGIN, 'Content-Type': 'application/json' },
    body: '{}',
  });
  return { signIn: JSON.parse(session.text).available === true };
}

/** Checks until all is well, or for `patience` ms: a new deployment takes a while to spread. */
export async function checkStaging({ patience = 180_000, interval = 5_000, ...where }) {
  const deadline = Date.now() + patience;
  for (;;) {
    try {
      return await check(where);
    } catch (error) {
      if (Date.now() + interval > deadline) throw error;
      await sleep(interval);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [revision, site = SITE_ORIGIN, auth = AUTH_ORIGIN] = process.argv.slice(2);
  assert.match(revision ?? '', /^[0-9a-f]{40}$/, 'Give the full commit that was deployed.');
  const { signIn } = await checkStaging({ revision, site, auth });
  console.log(`Staging has ${revision}. Sign-in is ${signIn ? 'on' : 'not set up'}.`);
}
