import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleSharing, type SharingEnv } from '../../../../worker/sharing.js';
import { readBody } from './request-body.js';

/**
 * `chunks`, handed over one at a time and only as they are read: how many bytes were taken, and
 * whether the reader gave up on the rest. With `fail`, the body breaks once they are taken.
 */
function stream(chunks: Uint8Array[], options: { fail?: Error } = {}) {
  const taken = { bytes: 0, cancelled: false };
  let next = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (next === chunks.length) {
          if (options.fail) controller.error(options.fail);
          else controller.close();
          return;
        }
        const chunk = chunks[next++];
        taken.bytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
      cancel() {
        taken.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { body, taken };
}

const bytes = (length: number, fill = 0x61) => new Uint8Array(length).fill(fill);
/** A MiB, a KiB at a time. */
const mebibyte = () => Array.from({ length: 1024 }, () => bytes(1024));

function request(body: BodyInit | null, headers: Record<string, string> = {}): Request {
  const init: RequestInit & { duplex: 'half' } = { method: 'POST', headers, body, duplex: 'half' };
  return new Request('https://server.example/api', init);
}

describe('readBody', () => {
  it('hands back a body within the limit byte for byte', async () => {
    const { body } = stream([bytes(3, 0x61), bytes(4, 0x62), bytes(3, 0x63)]);
    expect(await readBody(request(body), 10)).toEqual(
      new Uint8Array([97, 97, 97, 98, 98, 98, 98, 99, 99, 99]),
    );
  });

  it('stops at the first chunk past the limit, and reads no further', async () => {
    const { body, taken } = stream(mebibyte());
    expect(await readBody(request(body), 4096)).toBeNull();
    expect(taken.cancelled).toBe(true);
    expect(taken.bytes).toBe(5 * 1024);
  });

  it('refuses a body whose stated length is over the limit, without reading it', async () => {
    const { body, taken } = stream([bytes(4)]);
    expect(await readBody(request(body, { 'Content-Length': '11' }), 10)).toBeNull();
    expect(taken.bytes).toBe(0);
  });

  it('goes by the bytes, whatever length the request states', async () => {
    const under = stream(mebibyte());
    expect(await readBody(request(under.body, { 'Content-Length': '2' }), 4096)).toBeNull();
    expect(under.taken.cancelled).toBe(true);
    expect(under.taken.bytes).toBe(5 * 1024);
    const unreadable = stream([bytes(6)]);
    expect(await readBody(request(unreadable.body, { 'Content-Length': 'many' }), 10)).toEqual(
      bytes(6),
    );
  });

  it('counts bytes, not characters', async () => {
    // Five characters, ten bytes in UTF-8.
    const read = await readBody(request('ééééé'), 10);
    expect(read?.byteLength).toBe(10);
    expect(new TextDecoder().decode(read ?? undefined)).toBe('ééééé');
    expect(await readBody(request('éééééa'), 10)).toBeNull();
  });

  it('hands back nothing for a request without a body', async () => {
    const empty = new Request('https://server.example/api', { method: 'POST' });
    expect(await readBody(empty, 10)).toEqual(new Uint8Array(0));
  });

  it('lets a body that breaks while it is read fail the read', async () => {
    const { body } = stream([bytes(2)], { fail: new TypeError('the connection closed') });
    await expect(readBody(request(body), 10)).rejects.toThrow('the connection closed');
  });
});

describe('the sharing routes', () => {
  const origin = 'https://pages.example';
  const allow = { limit: async () => ({ success: true }) };
  const env: SharingEnv = {
    ALLOWED_ORIGINS: origin,
    SESSION_SECRET: btoa('x'.repeat(32)),
    SHARING_ENABLED: 'true',
    // Never reached: a create whose body is refused stops before the database.
    SHARES: {
      prepare: () => {
        throw new Error('the database was asked');
      },
      batch: () => Promise.reject(new Error('the database was asked')),
    },
    SHARE_CREATE_IP: allow,
    SHARE_LOOKUP_IP: allow,
    SHARE_LOOKUP_SITE: allow,
  };

  function create(body: BodyInit) {
    const init: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    };
    return handleSharing(new Request('https://worker.example/api/share', init), env);
  }

  it('refuse a create over the limit that states no length, without reading it whole', async () => {
    const { body, taken } = stream(mebibyte());
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad-request' });
    expect(taken.cancelled).toBe(true);
    expect(taken.bytes).toBeLessThan(64 * 1024);
  });

  it('refuse a create whose body breaks while it is read', async () => {
    const { body } = stream([bytes(2)], { fail: new TypeError('the connection closed') });
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad-request' });
  });
});

/** From the working directory, `apps/web`, as the other source-reading tests do. */
const web = process.cwd();

/** The code under `dir`: not its tests, nor what tools leave beside it (`.wrangler/`). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name.startsWith('.') || name === 'node_modules') return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|mts|mjs)$/.test(name) && !/\.test\.(ts|mjs)$/.test(name) ? [path] : [];
  });
}

describe('the one reader', () => {
  it('is how the sign-in and the sharing routes read a request', () => {
    for (const route of ['../../worker/sharing.ts', 'src/server/github-auth.ts']) {
      const source = readFileSync(resolve(web, route), 'utf8');
      expect(source, route).toMatch(/import \{ readBody \} from '[./a-z-]*\/request-body\.js';/);
      expect(source, route).toMatch(/readBody\(request, /);
    }
  });

  it('is the only code of the routes that reads a request itself', () => {
    const readsARequest =
      /request\.body\??\.getReader\(|request\.(text|json|arrayBuffer|blob|formData)\(/;
    const readers = [
      ...sources(resolve(web, 'src/server')),
      ...sources(resolve(web, '../../worker')),
    ]
      .filter((path) => readsARequest.test(readFileSync(path, 'utf8')))
      .map((path) => relative(web, path))
      .sort();
    expect(readers).toEqual([
      // The analytics collector, a Worker of its own, answers differently (413) and is left as it is.
      '../../worker/analytics/index.ts',
      'src/server/request-body.ts',
    ]);
  });
});
