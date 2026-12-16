import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The same two addresses as apps/web/src/analytics/beacon.ts.
const BEACON_SCRIPT = 'https://static.cloudflareinsights.com/beacon.min.js';
const BEACON_REPORT = 'https://cloudflareinsights.com/cdn-cgi/rum';

export function publishLanding(html, env) {
  if (env.LANDING_ANALYTICS_ENABLED !== 'true') return html;
  const origin = env.VITE_ANALYTICS_ORIGIN;
  if (!/^https:\/\/layerbench-analytics(?:-staging)?\.rafaelromao\.workers\.dev$/.test(origin))
    throw Error('Invalid collector');
  if (
    !html.includes('data-analytics-enabled="false"') ||
    !html.includes("default-src 'none';") ||
    html.includes('connect-src ')
  )
    throw Error('Unexpected landing policy');
  const token = env.LANDING_WEB_ANALYTICS_TOKEN;
  if (token && (!/^[0-9a-f]{32}$/.test(token) || !html.includes("script-src 'self';")))
    throw Error('Invalid Web Analytics token or landing policy');
  const published = html
    .replace(
      'data-analytics-enabled="false"',
      `data-analytics-enabled="true" data-analytics-origin="${origin}"`,
    )
    .replace("default-src 'none';", `default-src 'none'; connect-src ${origin}/api/analytics;`);
  if (!token) return published;
  return published
    .replace('data-analytics-enabled="true"', `$& data-web-analytics-token="${token}"`)
    .replace("script-src 'self';", `script-src 'self' ${BEACON_SCRIPT};`)
    .replace('/api/analytics;', `/api/analytics ${BEACON_REPORT};`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2];
  writeFileSync(path, publishLanding(readFileSync(path, 'utf8'), process.env));
}
