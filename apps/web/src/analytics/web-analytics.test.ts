import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEACON_REPORT, BEACON_SCRIPT } from './beacon.js';
import { setAnalyticsChoice } from './privacy.js';
import { startWebAnalytics } from './web-analytics.js';

const TOKEN = 'a'.repeat(32);
const CONNECT = `connect-src 'self' https://api.github.com ${BEACON_REPORT}`;

const scripts = () => [...document.head.querySelectorAll('script')];
const policies = () =>
  [...document.head.querySelectorAll<HTMLMetaElement>('meta[http-equiv]')].map((m) => m.content);

function policy(content: string) {
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = content;
  document.head.append(meta);
}

describe("Cloudflare's web analytics beacon", () => {
  beforeEach(() => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'true');
    const tab = new EventTarget();
    vi.stubGlobal(
      'window',
      Object.assign(tab, {
        location: new URL('https://layerbench.github.io/'),
        top: tab,
        self: tab,
      }),
    );
    document.head.innerHTML = '';
    localStorage.clear();
    setAnalyticsChoice('essential');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    document.head.innerHTML = '';
    localStorage.clear();
  });

  it('loads once, with the site token, while the essential counts are allowed', () => {
    policy(`default-src 'self'; ${CONNECT}`);
    startWebAnalytics(TOKEN);
    setAnalyticsChoice('all');
    expect(scripts().map((s) => [s.type, s.src, s.dataset.cfBeacon])).toEqual([
      ['module', BEACON_SCRIPT, JSON.stringify({ token: TOKEN })],
    ]);
  });

  it('loads nothing for an objection, GPC, an inactive build, a bad token or no policy', () => {
    startWebAnalytics(TOKEN);
    policy(CONNECT);
    startWebAnalytics(undefined);
    startWebAnalytics('not-a-token');
    setAnalyticsChoice('none');
    startWebAnalytics(TOKEN);
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true });
    setAnalyticsChoice('essential');
    startWebAnalytics(TOKEN);
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'false');
    startWebAnalytics(TOKEN);
    expect(scripts()).toEqual([]);
  });

  it('starts when the counts are turned on later', () => {
    policy(CONNECT);
    setAnalyticsChoice('none');
    startWebAnalytics(TOKEN);
    expect(scripts()).toEqual([]);
    setAnalyticsChoice('essential');
    expect(scripts()).toHaveLength(1);
  });

  it('once switched off, forbids the report address and keeps the rest', () => {
    policy(`default-src 'self'; ${CONNECT}`);
    startWebAnalytics(TOKEN);
    setAnalyticsChoice('none');
    expect(policies().at(-1)).toBe("connect-src 'self' https://api.github.com");
    setAnalyticsChoice('essential');
    expect(scripts()).toHaveLength(1);
    expect(policies()).toHaveLength(2);
  });
});
