import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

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
  return html
    .replace(
      'data-analytics-enabled="false"',
      `data-analytics-enabled="true" data-analytics-origin="${origin}"`,
    )
    .replace("default-src 'none';", `default-src 'none'; connect-src ${origin}/api/analytics;`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2];
  writeFileSync(path, publishLanding(readFileSync(path, 'utf8'), process.env));
}
