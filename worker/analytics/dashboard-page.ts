import type { DashboardData } from './dashboard.js';
import { template } from './dashboard-view.js';

export function renderDashboardPage(data: DashboardData, nonce: string): string {
  const json = JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
  return template.replaceAll('NONCE', nonce).replace('"SNAPSHOT"', () => json);
}
