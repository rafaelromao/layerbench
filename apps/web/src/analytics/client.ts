import { APP_ORIGIN, LANDING_ORIGIN } from '../contract/deployment.js';
import {
  type AnalyticsEvent,
  type AnalyticsTier,
  type Dimensions,
  durationBucket,
  EVENT_TIERS,
  type EventName,
  MAX_BATCH_BYTES,
  MAX_BATCH_EVENTS,
  parseEvent,
  routeName,
} from '../contract/events.js';
import {
  analyticsConfigured,
  essentialAllowed,
  optionalAllowed,
  subscribeAnalyticsPreference,
} from './privacy.js';

interface Options {
  allowed: (tier: AnalyticsTier) => boolean;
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

  function discardDisallowed(): void {
    queue = queue.filter((event) => allowed(EVENT_TIERS[event.name]));
    if (!queue.length) clear();
  }

  function flush(): void {
    discardDisallowed();
    const events = queue;
    clear();
    if (!events.length) return;
    const body = JSON.stringify({ version: 1, events });
    if (new TextEncoder().encode(body).byteLength > MAX_BATCH_BYTES) {
      if (import.meta.env.DEV) console.warn('Analytics batch exceeds the byte limit');
      return;
    }
    try {
      void Promise.resolve(deliver(body)).catch(() => {});
    } catch {
      // Analytics must never prevent a user action.
    }
  }

  function track<N extends EventName>(name: N, dimensions: Dimensions<N>): void {
    discardDisallowed();
    const event = parseEvent({ name, dimensions }, publicIds);
    if (!event || !allowed(EVENT_TIERS[event.name])) return;
    queue.push(event);
    if (queue.length >= MAX_BATCH_EVENTS) flush();
    else if (timer === undefined) timer = setTimeout(flush, 30_000);
  }

  return { track, flush, discardDisallowed };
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
    const configured = new URL(origin);
    if (configured.protocol !== 'https:' || configured.href !== `${configured.origin}/`) return;
    endpoint = new URL('/api/analytics', configured.origin);
  } catch {
    return;
  }
  client = createAnalyticsClient({
    allowed: (tier) =>
      analyticsConfigured() && (tier === 'essential' ? essentialAllowed() : optionalAllowed()),
    publicIds,
    deliver: (body) =>
      fetch(endpoint, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'text/plain' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        redirect: 'error',
      }),
  });
  subscribeAnalyticsPreference(() => {
    client?.discardDisallowed();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') client?.flush();
  });
  // A later opt-in never authorizes reporting a previous page load.
  if (analyticsConfigured() && optionalAllowed()) {
    const loaded = () => {
      try {
        const navigation = performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined;
        const host = document.referrer ? new URL(document.referrer).hostname : '';
        const source = !host
          ? 'unknown'
          : host === 'github.com'
            ? 'github'
            : [APP_ORIGIN, LANDING_ORIGIN].some((origin) => new URL(origin).hostname === host)
              ? 'layerbench'
              : 'external';
        track('page_loaded', {
          source,
          duration: navigation?.domContentLoadedEventEnd
            ? durationBucket(navigation.domContentLoadedEventEnd)
            : 'unknown',
        });
      } catch {
        /* Navigation timing is optional. */
      }
    };
    if (document.readyState === 'complete') loaded();
    else window.addEventListener('load', loaded, { once: true });
  }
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
