import { type AuthEnv, sharingAccount } from '../apps/web/src/server/github-auth.js';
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

  try {
    if (request.method === 'POST' && url.pathname === '/api/share') {
      const body = (await request.json()) as Record<string, unknown>;
      const account = await sharingAccount(body.session, env.SESSION_SECRET ?? '');
      if (!account) return reply({ error: 'sign-in-required' }, 401);
      if (
        typeof body.target !== 'string' ||
        !/^\/(?:analyze|compare)\?/.test(body.target) ||
        !parsePortableTarget(body.target, origin, true).ok ||
        typeof body.idempotencyKey !== 'string'
      )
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
