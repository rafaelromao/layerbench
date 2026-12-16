import { describe, expect, it } from 'vitest';
import type { DashboardData } from '../../../../worker/analytics/dashboard.js';
import { renderDashboardPage } from '../../../../worker/analytics/dashboard-page.js';

const data: DashboardData = {
  meta: {
    from: '2026-12-13',
    to: '2026-12-15',
    today: '2026-12-16',
    site: 'both',
    preset: 'custom',
    missing: ['2026-12-14'],
    throttled: [{ day: '2026-12-15', site: 'app', estimated_events: 1 }],
    detailLimit: 2500,
    detailsTruncated: false,
    partial: true,
    note: 'Sampling-weighted accepted events, not visitors.',
    tiers: { app_opened: 'essential', feature_opened: 'essential', layout_opened: 'optional' },
  },
  days: [
    { day: '2026-12-13', refreshed_at: '2026-12-14T03:17:00Z' },
    { day: '2026-12-15', refreshed_at: '2026-12-16T03:17:00Z' },
  ],
  daily: [
    { day: '2026-12-13', site: 'app', estimated_events: 5 },
    { day: '2026-12-15', site: 'landing', estimated_events: 2 },
  ],
  events: [
    { site: 'app', event: 'app_opened', estimated_events: 3 },
    { site: 'app', event: 'feature_opened', estimated_events: 2 },
    { site: 'landing', event: 'landing_opened', estimated_events: 2 },
  ],
  details: [
    {
      day: '2026-12-13',
      site: 'app',
      event: 'app_opened',
      dimensions: '{"route":"guide"}',
      estimated_events: 3,
    },
    {
      day: '2026-12-13',
      site: 'app',
      event: 'feature_opened',
      dimensions: '{"feature":"analyze"}',
      estimated_events: 2,
    },
    {
      day: '2026-12-15',
      site: 'landing',
      event: 'layout_opened',
      dimensions: '{"layoutType":"bundled","publicId":"romak"}',
      estimated_events: 1,
    },
    {
      day: '2026-12-15',
      site: 'app',
      event: 'operation_failed',
      dimensions: '{"operation":"import","category":"invalid"}',
      estimated_events: 1,
    },
  ],
  budget: [{ day: '2026-12-15', site: 'app', batches: 4 }],
};

function mount(page: DashboardData): Document {
  const html = renderDashboardPage(page, 'test-nonce');
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const scripts = Array.from(document.querySelectorAll('script'));
  const app = scripts[scripts.length - 1];
  // biome-ignore lint/security/noGlobalEval: execute the dashboard's own generated inline script in jsdom.
  window.eval(app.textContent ?? '');
  return document;
}

describe('dashboard page', () => {
  it('renders interactive reports, tabs and the daily chart without script errors', () => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    const page = mount(data);
    expect(page.querySelector('#chart svg')).not.toBeNull();
    expect(page.querySelectorAll('#chart svg rect.bar')).toHaveLength(2);
    expect(page.querySelectorAll('#chart svg rect.missing-mark')).toHaveLength(1);
    expect(page.querySelector('#daily-table table')).not.toBeNull();
    expect(page.querySelector('#daily-table')?.textContent).toContain('Reconciled');
    expect(page.querySelector('#events-table')?.textContent).toContain('app_opened');
    expect(page.querySelector('#events-table')?.textContent).toContain('essential');
    expect(page.querySelector('#site-mix')?.textContent).toContain('App');
    expect(page.querySelector('#tier-mix')?.textContent).toContain('Optional');
    expect(page.querySelector('#layouts-opened')?.textContent).toContain('romak (bundled)');
    expect(page.querySelector('#failures-table')?.textContent).toContain('import · invalid');
    expect(page.querySelector('#missing-days')?.textContent).toContain('2026-12-14');
    expect(page.querySelector('#throttle-table')?.textContent).toContain('2026-12-15');
    expect(page.querySelector('#budget-table')?.textContent).toContain('4 / 1000');
    const layoutsTab = page.querySelector<HTMLButtonElement>('#tab-layouts')!;
    layoutsTab.click();
    expect(layoutsTab.getAttribute('aria-selected')).toBe('true');
    expect(page.querySelector<HTMLElement>('#panel-layouts')?.hidden).toBe(false);
    expect(page.querySelector<HTMLElement>('#panel-overview')?.hidden).toBe(true);
  });

  it('drills into a feature and keeps missing days distinct from zero', () => {
    const page = mount(data);
    page.querySelector<HTMLButtonElement>('#top button')!.click();
    expect(page.querySelector('#chart-title')?.textContent).toBe('Analyze opens by day');
    expect(page.querySelector('#site-mix')?.textContent).toContain('App 2');
    expect(page.querySelector('#metrics')?.textContent).not.toContain('vs prior');
    const chart = page.querySelector('#chart')!;
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(chart.getAttribute('aria-valuetext')).toContain('Missing day');
    page.querySelector<HTMLButtonElement>('#lines')!.click();
    expect(chart.querySelectorAll('circle')).toHaveLength(4);
  });

  it('compares equal windows only with complete coverage', () => {
    const complete = {
      ...data,
      meta: { ...data.meta, missing: [], throttled: [], partial: false },
      daily: [
        { day: '2026-12-14', site: 'app' as const, estimated_events: 4 },
        { day: '2026-12-15', site: 'app' as const, estimated_events: 6 },
      ],
    };
    expect(mount(complete).querySelector('.stat')?.textContent).toContain('↑ 50%');
    expect(
      mount({
        ...complete,
        meta: { ...complete.meta, throttled: data.meta.throttled },
      }).querySelector('.stat')?.textContent,
    ).not.toContain('vs prior');
  });

  it('ranks gains and losses by magnitude and drills into the selected layout', () => {
    const layout = (day: string, publicId: string, estimated_events: number) => ({
      day,
      site: 'app' as const,
      event: 'layout_opened',
      dimensions: JSON.stringify({ publicId, layoutType: 'bundled' }),
      estimated_events,
    });
    const page = mount({
      ...data,
      meta: { ...data.meta, missing: [], throttled: [], partial: false },
      details: [
        layout('2026-12-13', 'sturdy', 100),
        layout('2026-12-14', 'romak', 10),
        layout('2026-12-15', 'romak', 3),
        layout('2026-12-15', 'qwerty', 4),
      ],
    });
    page.querySelector<HTMLButtonElement>('#popular .switch button:last-child')!.click();
    const rows = page.querySelectorAll('#popular .change');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('-7');
    expect(rows[1].textContent).toContain('+4');
    rows[0].querySelector('button')!.click();
    expect(page.querySelector('#chart-title')?.textContent).toContain('romak');
    expect(page.querySelector('#site-mix')?.textContent).toContain('App 13');
    expect(mount(data).querySelector('#popular .switch')).toBeNull();
  });

  it('shows teaching empty states when there are no events', () => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    const empty: DashboardData = {
      ...data,
      meta: { ...data.meta, missing: [], throttled: [], partial: false, site: 'app' },
      days: [],
      daily: [],
      events: [],
      details: [],
      budget: [],
    };
    const page = mount(empty);
    expect(page.querySelector('#events-table')?.textContent).toContain(
      'No accepted events in this range.',
    );
    expect(page.querySelector('#chart svg')).not.toBeNull();
    expect(page.querySelector('#missing-days')?.textContent).toContain(
      'Every day in the range has a reconciliation.',
    );
    expect(page.querySelector('.stat')?.textContent).toContain('0');
  });
});
