import { type AuthEnv, sharingAccount } from '../apps/web/src/server/github-auth.js';
import { parsePortableTarget } from '../apps/web/src/url/share-target.js';
import { type BlockAlertEnv, sendBlockAlert } from './block-alert.js';
import {
  createSnapshot,
  expireSnapshots,
  openSnapshot,
  type SnapshotDb,
} from './snapshot-store.js';

export interface SharingEnv extends AuthEnv, BlockAlertEnv {
  SHARING_ENABLED?: string;
  SHARES?: SnapshotDb;
  SHARE_LOOKUP_IP?: RateLimit;
  SHARE_LOOKUP_SITE?: RateLimit;
  SHARE_CREATE_IP?: RateLimit;
}

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

const maxTargetBytes = 48 * 1024;
const maxBodyBytes = maxTargetBytes + 3 * 1024;
const idempotencyKey = /^\d{13}\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const dayMs = 86_400_000;

function freshKey(key: string): boolean {
  if (!idempotencyKey.test(key)) return false;
  const age = Date.now() - Number(key.slice(0, 13));
  return age <= 2 * dayMs && age >= -300_000;
}

async function readCreation(request: Request): Promise<Record<string, unknown> | null> {
  if (
    request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json' ||
    Number(request.headers.get('Content-Length')) > maxBodyBytes ||
    !request.body
  )
    return null;

  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBodyBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    const parsed: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const body = parsed as Record<string, unknown>;
    if (Object.keys(body).some((key) => !['session', 'target', 'idempotencyKey'].includes(key)))
      return null;
    return body;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

/**
 * The structure of a portable target: route, known parameters, canonical order, size and
 * characters. The Worker does not inflate layouts or decode rules, which keeps a create within
 * the Free CPU limit. The browser checks the contents before it creates a link and again when
 * it opens one, so a stored target is only ever a request the app validates itself.
 */
function validTarget(target: string, origin: string): boolean {
  if (
    target.length > maxTargetBytes ||
    !/^[!-~]+$/.test(target) ||
    !/^\/(?:analyze|compare)\/?\?/.test(target)
  )
    return false;
  const portable = parsePortableTarget(target, origin, true, true, false);
  if (!portable.ok) return false;
  return [portable.fragment.layout, portable.fragment.b].every(
    (value) => value === undefined || /^inline:[A-Za-z0-9_-]+$/.test(value),
  );
}

export async function handleSharing(
  request: Request,
  env: SharingEnv,
  ctx?: { waitUntil(promise: Promise<unknown>): void },
): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
  const allowed = env.ALLOWED_ORIGINS?.split(',').some((value) => value.trim() === origin);
  if (!allowed && (origin !== null || request.method !== 'GET'))
    return Response.json({ error: 'forbidden' }, { status: 403, headers });
  const cors = origin ? { ...headers, 'Access-Control-Allow-Origin': origin } : headers;
  const reply = (body: unknown, status: number) => Response.json(body, { status, headers: cors });
  const { SHARES: db, SHARE_CREATE_IP, SHARE_LOOKUP_IP, SHARE_LOOKUP_SITE } = env;
  if (
    env.SHARING_ENABLED !== 'true' ||
    !db ||
    !SHARE_CREATE_IP ||
    !SHARE_LOOKUP_IP ||
    !SHARE_LOOKUP_SITE
  )
    return reply({ error: 'unavailable' }, 503);
  if (url.search) return reply({ error: 'bad-request' }, 400);
  if (request.method === 'OPTIONS' && url.pathname === '/api/share') {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      },
    });
  }

  // Cloudflare supplies this header at ingress. It is used only in an ephemeral edge limiter.
  // Sent after the response, and only by the request that records the block.
  const onBlock = (reason: string, blockedAt: number) => {
    const sent = sendBlockAlert(env, reason, blockedAt);
    ctx?.waitUntil(sent);
  };
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  try {
    if (request.method === 'POST' && url.pathname === '/api/share' && origin) {
      if (!env.SESSION_SECRET) return reply({ error: 'unavailable' }, 503);
      if (!(await SHARE_CREATE_IP.limit({ key: ip })).success)
        return reply({ error: 'rate-limited' }, 429);
      const body = await readCreation(request);
      if (typeof body?.idempotencyKey !== 'string' || !freshKey(body.idempotencyKey))
        return reply({ error: 'bad-request' }, 400);
      const account = await sharingAccount(body.session, env.SESSION_SECRET ?? '');
      if (!account) return reply({ error: 'sign-in-required' }, 401);
      if (typeof body.target !== 'string' || !validTarget(body.target, origin))
        return reply({ error: 'invalid-target' }, 400);
      const result = await createSnapshot(db, account, body.idempotencyKey, body.target, onBlock);
      switch (result.status) {
        case 'created':
        case 'replay':
          return reply({ id: result.id }, result.status === 'created' ? 201 : 200);
        case 'key-conflict':
          return reply({ error: result.status }, 409);
        case 'account-quota':
          return reply({ error: result.status }, 429);
        case 'blocked':
        case 'unavailable':
          return reply({ error: result.status }, 503);
      }
    }

    const id = /^\/api\/share\/([A-Za-z0-9]{6})$/.exec(url.pathname)?.[1];
    if (request.method !== 'GET' || !id) return reply({ error: 'bad-request' }, 400);
    if (
      !(await SHARE_LOOKUP_IP.limit({ key: ip })).success ||
      !(await SHARE_LOOKUP_SITE.limit({ key: 'lookup' })).success
    )
      return reply({ error: 'rate-limited' }, 429);
    const opened = await openSnapshot(db, id, onBlock);
    if ('target' in opened) return reply(opened, 200);
    return reply(opened, opened.error === 'not-found' ? 404 : 503);
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
}

export async function sweepSharing(env: SharingEnv, scheduledTime: number): Promise<void> {
  if (env.SHARING_ENABLED === 'true' && env.SHARES) {
    await expireSnapshots(env.SHARES, scheduledTime);
  }
}
