import { BEACON_REPORT, BEACON_SCRIPT } from './beacon.js';
import { analyticsConfigured, essentialAllowed, subscribeAnalyticsPreference } from './privacy.js';

/**
 * Page views and their countries, counted by Cloudflare's own script, under the same gate as the
 * essential counts. A loaded script cannot be unloaded, so switching off adds a second policy
 * without its report address: the browser then refuses whatever it tries to send.
 */
export function startWebAnalytics(token: string | undefined): void {
  if (!token || !/^[0-9a-f]{32}$/.test(token) || !analyticsConfigured()) return;
  const connect = document
    .querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')
    ?.content.split(';')
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith('connect-src '))
    ?.split(' ');
  // Without the built policy there would be no way to stop the script again.
  if (!connect?.includes(BEACON_REPORT)) return;
  let state: 'idle' | 'loaded' | 'stopped' = 'idle';
  const update = () => {
    if (state === 'idle' && essentialAllowed()) {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = BEACON_SCRIPT;
      script.dataset.cfBeacon = JSON.stringify({ token });
      document.head.append(script);
      state = 'loaded';
    } else if (state === 'loaded' && !essentialAllowed()) {
      const block = document.createElement('meta');
      block.httpEquiv = 'Content-Security-Policy';
      block.content = connect.filter((source) => source !== BEACON_REPORT).join(' ');
      document.head.append(block);
      state = 'stopped';
    }
  };
  subscribeAnalyticsPreference(update);
  update();
}
