import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { AUTH_ORIGIN, SITE_ORIGIN } from './staging.mjs';
import { checkStaging } from './staging-smoke.mjs';

const REVISION = 'a'.repeat(40);
const PRODUCTION = 'https://layerbench.github.io';

/** The site and the Worker as they answer when all is well; a test changes one answer. */
function answers() {
  const page = (policy = AUTH_ORIGIN) => ({
    status: 200,
    headers: { 'X-Robots-Tag': 'noindex' },
    body: `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' ${policy}" />`,
  });
  const manifest = { app: REVISION, layouts: ['qwerty', 'community:ada'] };
  return {
    page,
    site: {
      '/': page(),
      '/analyze/': page(),
      '/layout/community:ada/': page(),
      '/preview/manifest.json': { ...page(), body: JSON.stringify(manifest) },
      missing: { ...page(), status: 404 },
    },
    share: {
      [SITE_ORIGIN]: {
        status: 404,
        headers: { 'Access-Control-Allow-Origin': SITE_ORIGIN, 'Cache-Control': 'no-store' },
        body: '{"error":"not-found"}',
      },
      [PRODUCTION]: { status: 403, headers: {}, body: '{"error":"forbidden"}' },
    },
    session: { status: 200, headers: {}, body: '{"available":false,"signedIn":false}' },
  };
}

/** Serves `given` for the length of a test: the app under `/site`, the Worker under `/worker`. */
async function serve(t, given) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url);
    const answer = path.startsWith('/site')
      ? (given.site[path.slice('/site'.length)] ?? given.site.missing)
      : path === '/worker/api/share/000000'
        ? given.share[request.headers.origin]
        : given.session;
    if (!answer) return response.destroy();
    response.writeHead(answer.status, answer.headers);
    response.end(answer.body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return { revision: REVISION, site: `${base}/site`, auth: `${base}/worker`, patience: 0 };
}

test('a site and a Worker served as they should be pass, and sign-in is reported', async (t) => {
  const given = answers();
  const where = await serve(t, given);
  assert.deepEqual(await checkStaging(where), { signIn: false });

  given.session.body = '{"available":true,"signedIn":false}';
  assert.deepEqual(await checkStaging(where), { signIn: true });
});

const wrong = {
  'another revision': [
    (a) => (a.site['/preview/manifest.json'].body = '{"app":"bbb","layouts":[]}'),
    /revision/,
  ],
  'a page search engines may list': [(a) => (a.site['/'].headers = {}), /noindex on \S+\/site\/$/m],
  'a 404 page search engines may list': [(a) => (a.site.missing.headers = {}), /noindex/],
  'an unknown address answered as if it were there': [
    (a) => (a.site.missing.status = 200),
    /200, not 404/,
  ],
  "a 404 that is not the app's page": [(a) => (a.site.missing.body = 'Not found'), /404 page/],
  "a policy that names production's Worker": [
    (a) => (a.site['/'] = a.page('https://layerbench-auth.rafaelromao.workers.dev')),
    /policy/,
  ],
  "a community layout's page that is missing": [
    (a) => delete a.site['/layout/community:ada/'],
    /community:ada.*404, not 200/,
  ],
  'an unknown link answered with an error': [
    (a) => (a.share[SITE_ORIGIN].status = 503),
    /503, not 404/,
  ],
  "a Worker that does not name staging's origin": [
    (a) => (a.share[SITE_ORIGIN].headers = { 'Cache-Control': 'no-store' }),
    /origin/,
  ],
  "a Worker that answers production's app": [
    (a) => (a.share[PRODUCTION].status = 404),
    /404, not 403/,
  ],
  'a Worker that does not answer': [(a) => delete a.share[SITE_ORIGIN], /api\/share/],
};
for (const [name, [change, message]] of Object.entries(wrong)) {
  test(`fails on ${name}`, async (t) => {
    const given = answers();
    change(given);
    await assert.rejects(checkStaging(await serve(t, given)), message);
  });
}

test('waits for a deployment that is still spreading', async (t) => {
  const given = answers();
  const manifest = given.site['/preview/manifest.json'];
  const { body } = manifest;
  manifest.body = '{"app":"the one before","layouts":[]}';
  setTimeout(() => (manifest.body = body), 60);

  const where = { ...(await serve(t, given)), patience: 5_000, interval: 20 };
  assert.deepEqual(await checkStaging(where), { signIn: false });
});
