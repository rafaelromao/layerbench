import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEACON_SCRIPT } from './beacon.js';
import { setAnalyticsChoice } from './privacy.js';
import { startWebAnalytics } from './web-analytics.js';

const TOKEN = 'a'.repeat(32);

const scripts = () => [...document.head.querySelectorAll('script')];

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
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    document.head.innerHTML = '';
    localStorage.clear();
  });

  it('loads once, with the site token, whatever the optional preference says', () => {
    startWebAnalytics(TOKEN);
    startWebAnalytics(TOKEN);
    setAnalyticsChoice('essential');
    setAnalyticsChoice('all');
    expect(scripts().map((s) => [s.type, s.src, s.dataset.cfBeacon])).toEqual([
      ['module', BEACON_SCRIPT, JSON.stringify({ token: TOKEN })],
    ]);
  });

  it('is part of using the app: it loads with GPC, an earlier refusal or unreadable storage', () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true });
    localStorage.setItem('layerbench:analytics:app', 'none');
    startWebAnalytics(TOKEN);
    expect(scripts()).toHaveLength(1);
  });

  it('loads nothing in an inactive build or with a missing or malformed token', () => {
    startWebAnalytics(undefined);
    startWebAnalytics('not-a-token');
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'false');
    startWebAnalytics(TOKEN);
    expect(scripts()).toEqual([]);
  });
});
