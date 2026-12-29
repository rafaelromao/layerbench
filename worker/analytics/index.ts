import { APP_ORIGIN, LANDING_ORIGIN } from '../../apps/web/src/contract/deployment.js';
import {
  EVENT_TIERS,
  MAX_BATCH_BYTES,
  parseBatch,
  siteAllows,
  THROTTLE_MARKER,
} from '../../apps/web/src/contract/events.js';
import { BUNDLED_IDS } from '../../packages/core/src/layouts/bundled-ids.js';
import type { RateLimit } from '../rate-limit.js';
import { type Budget, reserve } from './budget.js';

export interface AnalyticsEnv {
  BUDGET?: Budget;
  ANALYTICS_ENABLED?: string;
  EVENTS?: { writeDataPoint(point: { indexes: string[]; blobs: string[] }): void };
  SOURCE_LIMIT?: RateLimit;
  SITE_LIMIT?: RateLimit;
  THROTTLE_NOTICE?: RateLimit;
}

const PUBLIC_IDS = new Set(BUNDLED_IDS);
const SITES = new Map([
  [APP_ORIGIN, 'app'],
  [LANDING_ORIGIN, 'landing'],
]);

async function readBody(request: Request): Promise<string | null> {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null && Number(contentLength) > MAX_BATCH_BYTES) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      size += chunk.value.byteLength;
      if (size > MAX_BATCH_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** An anonymous, best-effort collector. CORS is not authentication. */
export async function handleAnalytics(request: Request, env: AnalyticsEnv): Promise<Response> {
  const origin = request.headers.get('Origin') ?? '';
  const site = SITES.get(origin);
  if (new URL(request.url).pathname !== '/api/analytics' || !site)
    return new Response(null, { status: 404 });
  const headers = new Headers({
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  const response = (status: number) => new Response(null, { status, headers });
  if (
    env.ANALYTICS_ENABLED !== 'true' ||
    !env.EVENTS ||
    !env.BUDGET ||
    !env.SOURCE_LIMIT ||
    !env.SITE_LIMIT ||
    !env.THROTTLE_NOTICE
  ) {
    return response(503);
  }
  if (request.method === 'OPTIONS') return response(204);
  if (request.method !== 'POST') return response(405);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'text/plain') {
    return response(415);
  }
  try {
    const source = request.headers.get('CF-Connecting-IP');
    // The address is used transiently by the rate limiter, never written to the dataset or logs.
    if (!source || !(await env.SOURCE_LIMIT.limit({ key: source })).success) return response(429);
    if (!(await env.SITE_LIMIT.limit({ key: site })).success) {
      // A bounded signal, not an exact rejection count. Never let attackers amplify writes.
      if (
        (await env.THROTTLE_NOTICE.limit({ key: site })).success &&
        (await reserve(env.BUDGET, site))
      ) {
        env.EVENTS.writeDataPoint({
          indexes: [`${site}:${THROTTLE_MARKER}`],
          blobs: [site, THROTTLE_MARKER, '{}'],
        });
      }
      return response(429);
    }
    const body = await readBody(request);
    if (body === null) return response(413);
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return response(400);
    }
    const batch = parseBatch(value, PUBLIC_IDS);
    if (!batch) return response(400);
    // Reject a whole mixed batch rather than accept optional events under GPC.
    if (
      request.headers.get('Sec-GPC') === '1' &&
      batch.events.some((event) => EVENT_TIERS[event.name] === 'optional')
    )
      return response(403);
    // Prevent landing-page requests from claiming application activity or vice versa.
    if (batch.events.some((event) => !siteAllows(site, event.name))) {
      return response(400);
    }
    const slot = await reserve(env.BUDGET, site);
    if (!slot) return response(429);
    if (slot === 1000) {
      env.EVENTS.writeDataPoint({
        indexes: [`${site}:${THROTTLE_MARKER}`],
        blobs: [site, THROTTLE_MARKER, '{}'],
      });
      return response(429);
    }
    for (const event of batch.events) {
      env.EVENTS.writeDataPoint({
        indexes: [`${site}:${event.name}`],
        blobs: [site, event.name, JSON.stringify(event.dimensions)],
      });
    }
    return response(204);
  } catch {
    return response(503);
  }
}

export default { fetch: handleAnalytics };
