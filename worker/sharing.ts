import { type AuthEnv, sharingAccount } from '../apps/web/src/server/github-auth.js';
import { decodeInline } from '../apps/web/src/url/inline.js';
import { parsePortableTarget } from '../apps/web/src/url/share-target.js';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
}

export interface SharingEnv extends AuthEnv {
  SHARING_ENABLED?: string;
  SHARES?: { prepare(sql: string): Statement };
}

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const maxTargetBytes = 48 * 1024;
const maxBodyBytes = maxTargetBytes + 3 * 1024;
const maxInflatedLayoutBytes = 64 * 1024;
const idempotencyKey = /^\d{13}\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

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

async function validTarget(target: string, origin: string): Promise<boolean> {
  if (
    target.length > maxTargetBytes ||
    !/^[!-~]+$/.test(target) ||
    !/^\/(?:analyze|compare)\?/.test(target)
  )
    return false;
  const portable = parsePortableTarget(target, origin, true);
  if (!portable.ok) return false;
  for (const value of [portable.fragment.layout, portable.fragment.b]) {
    if (value === undefined) continue;
    const blob = value.slice('inline:'.length);
    if (!/^[A-Za-z0-9_-]+$/.test(blob)) return false;
    if (!(await decodeInline(blob, maxInflatedLayoutBytes)).ok) return false;
  }
  return true;
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const id = Array.from(bytes, (byte) => (byte < 248 ? alphabet[byte % 62] : ''))
    .join('')
    .slice(0, 6);
  if (id.length !== 6) throw new Error('Not enough random bytes');
  return id;
}

export async function handleSharing(request: Request, env: SharingEnv): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (
    !origin ||
    !env.ALLOWED_ORIGINS?.split(',')
      .map((value) => value.trim())
      .includes(origin)
  )
    return Response.json({ error: 'forbidden' }, { status: 403, headers });
  const cors = { ...headers, 'Access-Control-Allow-Origin': origin };
  const reply = (body: unknown, status: number) => Response.json(body, { status, headers: cors });
  const db = env.SHARES;
  if (env.SHARING_ENABLED !== 'true' || !db) return reply({ error: 'unavailable' }, 503);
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

  try {
    if (request.method === 'POST' && url.pathname === '/api/share') {
      const body = await readCreation(request);
      if (typeof body?.idempotencyKey !== 'string' || !idempotencyKey.test(body.idempotencyKey))
        return reply({ error: 'bad-request' }, 400);
      const account = await sharingAccount(body.session, env.SESSION_SECRET ?? '');
      if (!account) return reply({ error: 'sign-in-required' }, 401);
      if (typeof body.target !== 'string' || !(await validTarget(body.target, origin)))
        return reply({ error: 'invalid-target' }, 400);
      const row = await db
        .prepare(
          `INSERT INTO snapshots (id, target, account_id, request_key, created_day)
           VALUES (?, ?, ?, ?, unixepoch() / 86400) RETURNING id`,
        )
        .bind(randomId(), body.target, account, body.idempotencyKey)
        .first<{ id: string }>();
      return reply(row, 201);
    }

    const id = /^\/api\/share\/([A-Za-z0-9]{6})$/.exec(url.pathname)?.[1];
    if (request.method !== 'GET' || !id) return reply({ error: 'bad-request' }, 400);
    const row = await db
      .prepare('SELECT target FROM snapshots WHERE id = ? AND target IS NOT NULL')
      .bind(id)
      .first<{ target: string }>();
    return row ? reply(row, 200) : reply({ error: 'not-found' }, 404);
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
}
