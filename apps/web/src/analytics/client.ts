import { routeName } from './events.js';
import {
  type AnalyticsEvent,
  type Dimensions,
  type EventName,
  MAX_BATCH_BYTES,
  MAX_BATCH_EVENTS,
  parseEvent,
} from './events.js';
import { analyticsEnabled, subscribeAnalyticsPreference } from './privacy.js';

interface Options {
  allowed: () => boolean;
  publicIds: ReadonlySet<string>;
  deliver: (body: string) => unknown;
}

/** Memory-only best effort delivery; neither queueing nor transport is a product dependency. */
export function createAnalyticsClient({ allowed, publicIds, deliver }: Options) {
  let queue: AnalyticsEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear(): void {
    clearTimeout(timer);
    timer = undefined;
    queue = [];
  }

  function flush(): void {
    const events = queue;
    clear();
    if (!events.length || !allowed()) return;
    const body = JSON.stringify({ version: 1, events });
    if (new TextEncoder().encode(body).byteLength > MAX_BATCH_BYTES) return;
    try {
      void Promise.resolve(deliver(body)).catch(() => {});
    } catch {
      // Analytics must never prevent a user action.
    }
  }

  function track<N extends EventName>(name: N, dimensions: Dimensions<N>): void {
    if (!allowed()) {
      clear();
      return;
    }
    const event = parseEvent({ name, dimensions }, publicIds);
    if (!event) return;
    queue.push(event);
    if (queue.length >= MAX_BATCH_EVENTS) flush();
    else if (timer === undefined) timer = setTimeout(flush, 30_000);
  }

  return { track, flush, clear };
}

let client: ReturnType<typeof createAnalyticsClient> | undefined;

export function track<N extends EventName>(name: N, dimensions: Dimensions<N>): void {
  client?.track(name, dimensions);
}

/** Call only from the application's unframed production entry point. */
export function startAnalytics(publicIds: ReadonlySet<string>): void {
  if (client || !import.meta.env.PROD || import.meta.env.VITE_ANALYTICS_ENABLED !== 'true') return;
  const origin = import.meta.env.VITE_ANALYTICS_ORIGIN;
  if (!origin) return;
  let endpoint: URL;
  try {
    endpoint = new URL('/api/analytics', origin);
    if (endpoint.origin !== origin || endpoint.protocol !== 'https:') return;
  } catch {
    return;
  }
  client = createAnalyticsClient({
    allowed: analyticsEnabled,
    publicIds,
    deliver: (body) =>
      fetch(endpoint, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        redirect: 'error',
      }),
  });
  subscribeAnalyticsPreference(() => {
    if (!analyticsEnabled()) client?.clear();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') client?.flush();
  });
}

let lastRoute: ReturnType<typeof routeName> | undefined;

/** Only canonical routes leave the browser; repeated mounts and query changes do not count. */
export function recordRoute(pathname: string): void {
  const route = routeName(pathname);
  if (route === lastRoute) return;
  if (lastRoute === undefined) track('app_opened', { route });
  lastRoute = route;
  track('feature_opened', { feature: route });
}
