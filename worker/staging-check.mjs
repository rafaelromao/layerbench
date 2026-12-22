// Behaviour checks of the sharing API on an isolated staging Worker (README, Workers Free release
// gate). It writes synthetic links under made-up account IDs, so never point it at production.
// Run it from the repository root:
//
//   STAGING_URL=https://<staging Worker host> STAGING_ORIGIN=<allowed test origin> \
//   STAGING_SECRETS=worker/.wrangler/<staging secrets>.json \
//   node worker/staging-check.mjs <account ID> <all|near|blocked|disabled>
//
// `all` needs an account with no link today and uses its ten; `near` creates two near-limit links;
// `blocked` and `disabled` expect the hard block and the kill switch.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  encodeShareTarget,
  MAX_STORED_TARGET_CHARS,
  parseShareTarget,
} from '../apps/web/src/contract/share-contract.ts';

const { STAGING_URL, STAGING_ORIGIN, STAGING_SECRETS } = process.env;
const account = Number(process.argv[2]);
const mode = process.argv[3];
assert(STAGING_URL && STAGING_ORIGIN && STAGING_SECRETS, 'Set the three STAGING_ variables.');
assert(!new URL(STAGING_URL).hostname.startsWith('layerbench-auth.'), 'This is production.');
assert(Number.isInteger(account) && account > 0, 'Give a synthetic account ID.');
assert(['all', 'near', 'blocked', 'disabled'].includes(mode), 'Give a mode.');

// Fixtures: a bundled layout's snapshot, padded with text that does not compress.
const golden = readFileSync('packages/core/golden/inline-magic-romak.txt', 'utf8').trim();
const layout = JSON.parse(inflateSync(Buffer.from(golden, 'base64url')));
function side(seed, length, layer) {
  let state = seed;
  let description = '';
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    description += String.fromCharCode(32 + (state % 95));
  }
  const document = JSON.stringify({ ...layout, name: `Staging ${seed}`, description });
  return { ref: `inline:${deflateSync(document).toString('base64url')}`, layer };
}
const compare = (a, b) => encodeShareTarget({ route: 'compare', a, b });
const small = encodeShareTarget({ route: 'analyze', a: { ref: 'qwerty', layer: 0 } });
const mixed = compare({ ref: 'romak', layer: 1 }, side(29, 10, 2));
const first = side(17, 19_000, 1);
let near;
for (let low = 0, high = 30_000; low <= high; ) {
  const middle = (low + high) >> 1;
  const target = compare(first, side(29, middle, 2));
  if (target.length <= MAX_STORED_TARGET_CHARS) {
    near = target;
    low = middle + 1;
  } else high = middle - 1;
}
assert(near.length > 49_000 && parseShareTarget(near).ok);
// Exactly the limit: more of the last snapshot, which the Worker never opens.
const exact = near + 'A'.repeat(MAX_STORED_TARGET_CHARS - near.length);

const secret = JSON.parse(readFileSync(STAGING_SECRETS, 'utf8')).SESSION_SECRET;
const aes = await crypto.subtle.importKey('raw', Buffer.from(secret, 'base64'), 'AES-GCM', false, [
  'encrypt',
]);
const iv = crypto.getRandomValues(new Uint8Array(12));
const payload = JSON.stringify({ accountId: account, expiresAt: Date.now() + 600_000 });
const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, Buffer.from(payload));
const session = Buffer.concat([iv, Buffer.from(sealed)]).toString('base64url');

const key = () => `${Date.now()}.${crypto.randomUUID()}`;

/** One request, its status, headers and error checked. It prints no target, ID or session. */
async function request(label, status, { target, id, error, retry = key(), signedIn = true }) {
  const response = await fetch(`${STAGING_URL}/api/share${id ? `/${id}` : ''}`, {
    method: id ? 'GET' : 'POST',
    headers: { Origin: STAGING_ORIGIN, 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    body: id
      ? undefined
      : JSON.stringify({ target, idempotencyKey: retry, session: signedIn ? session : undefined }),
  });
  const data = await response.json().catch(() => ({}));
  const colo = response.headers.get('cf-ray')?.slice(-3);
  console.log(new Date().toISOString(), label, response.status, data.error ?? '', colo);
  assert.equal(response.status, status);
  assert.equal(data.error, error);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), STAGING_ORIGIN);
  return data;
}

async function createAndOpen(label, target) {
  const retry = key();
  const { id } = await request(label, 201, { target, retry });
  const opened = await request(`${label}: open`, 200, { id });
  assert(opened.target === target, 'The link opened another target.');
  return { id, retry };
}

console.log('near-limit target bytes', near.length);
if (mode === 'near') {
  await request('near: first', 201, { target: near });
  await request('near: next', 201, { target: near });
} else if (mode === 'blocked') {
  await request('create', 503, { target: small, error: 'blocked' });
  await request('open', 503, { id: '000000', error: 'blocked' });
} else if (mode === 'disabled') {
  await request('create', 503, { target: small, error: 'unavailable' });
  await request('open', 503, { id: '000000', error: 'unavailable' });
} else {
  const { id, retry } = await createAndOpen('near', near);
  await createAndOpen('small', small);
  const replay = await request('replay', 200, { target: near, retry });
  assert(replay.id === id, 'The replay gave another ID.');
  await request('conflict', 409, { target: small, retry, error: 'key-conflict' });
  await createAndOpen('mixed', mixed);
  await request('exact limit', 201, { target: exact });
  const invalid = {
    'one byte over': `${exact}A`,
    'unsupported field': `${small}&sample=1`,
    'repeated field': `${small}&layout=qwerty`,
    'other order': '/analyze?share=1&layout=qwerty',
    'absolute URL': `https://example.invalid${small}`,
    'bad escape': small.replace('qwerty', '%XX'),
  };
  for (const [label, target] of Object.entries(invalid))
    await request(label, 400, { target, error: 'invalid-target' });
  await request('no session', 401, { target: small, signedIn: false, error: 'sign-in-required' });
  await request('unknown ID', 404, { id: '000000', error: 'not-found' });
  // Six more make the account's ten.
  for (let i = 0; i < 3; i++) {
    await request('small', 201, { target: small });
    await request('near', 201, { target: near });
  }
  await request('eleventh', 429, { target: small, error: 'account-quota' });
}
console.log('ok', mode);
