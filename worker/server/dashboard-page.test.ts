import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DashboardData } from '../../../../worker/analytics/dashboard.js';
import { renderDashboardPage } from '../../../../worker/analytics/dashboard-page.js';
import { markup, script, style } from '../../../../worker/analytics/dashboard-view.js';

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
  web: { available: false, days: [], daily: [], breakdowns: [], truncated: false },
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

/** The data element's text: the snapshot as JSON, with what could end the element as `\uXXXX`. */
function embedded(page: DashboardData): string {
  return JSON.stringify(page).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// The document around the three parts, copied from the page as it was before they were split out.
// Editing it changes every page, so this test names it; editing a part leaves the test alone.
function served(nonce: string, json: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>LayerBench Analytics</title>
<style nonce="${nonce}">
${style}</style>
</head>
<body>
${markup}<script type="application/json" id="snapshot">${json}</script>
<script nonce="${nonce}">${script}</script>
</body>
</html>
`;
}

const tsc = join(
  dirname(createRequire(import.meta.url).resolve('typescript/package.json')),
  'bin',
  'tsc',
);

/** TypeScript's parse of a script: exit status 0 and no output when it parses. */
function parse(source: string) {
  const dir = mkdtempSync(join(tmpdir(), 'dashboard-script-'));
  try {
    writeFileSync(join(dir, 'dashboard-view.script.js'), source);
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        tsc,
        '--noEmit',
        '--allowJs',
        '--ignoreConfig',
        '--pretty',
        'false',
        '--target',
        'es2023',
        '--types',
        '',
        'dashboard-view.script.js',
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    return { status, stdout, stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('dashboard page parts', () => {
  const hostile: DashboardData = {
    ...data,
    meta: { ...data.meta, note: '</script><!-- <script> & > \u2028 \u2029 NONCE "SNAPSHOT" $& $$' },
  };

  it('serves the style, markup and script in the document, adding only the nonce and the data', () => {
    expect(renderDashboardPage(hostile, 'n0nce')).toBe(served('n0nce', embedded(hostile)));
  });

  it('gives the browser exactly the style, the data and the script', () => {
    const html = renderDashboardPage(hostile, 'n0nce');
    const page = new DOMParser().parseFromString(html, 'text/html');
    const styles = page.querySelectorAll('style');
    const scripts = page.querySelectorAll('script');
    expect(styles).toHaveLength(1);
    // The shell starts the style element on a line of its own.
    expect(styles[0].textContent).toBe(`\n${style}`);
    expect(scripts).toHaveLength(2);
    expect(scripts[0].textContent).toBe(embedded(hostile));
    expect(scripts[1].textContent).toBe(script);
  });

  it('has a script that parses', () => {
    // The check reports a syntax error, so a clean answer below means the script parsed.
    expect(parse('const a = ;')).toMatchObject({
      status: 1,
      stdout: expect.stringContaining('dashboard-view.script.js(1,11): error TS1109'),
    });
    expect(
      parse(script),
      'line 1 of dashboard-view.script.js is the line of `export const script` in dashboard-view.ts',
    ).toEqual({ status: 0, stdout: '', stderr: '' });
  });
});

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

  describe('web traffic', () => {
    const day = (value: string, site: 'app' | 'landing') => ({ day: value, site });
    const web = {
      available: true,
      days: [
        day('2026-12-14', 'app'),
        day('2026-12-14', 'landing'),
        day('2026-12-15', 'app'),
        day('2026-12-15', 'landing'),
      ],
      daily: [
        { day: '2026-12-14', site: 'app' as const, page_views: 10, visits: 4 },
        { day: '2026-12-14', site: 'landing' as const, page_views: 2, visits: 2 },
        { day: '2026-12-15', site: 'app' as const, page_views: 20, visits: 8 },
        { day: '2026-12-15', site: 'landing' as const, page_views: 5, visits: 5 },
      ],
      breakdowns: [
        {
          day: '2026-12-15',
          site: 'app' as const,
          kind: 'country' as const,
          key: 'BR',
          page_views: 12,
          visits: 5,
        },
        {
          day: '2026-12-15',
          site: 'app' as const,
          kind: 'country' as const,
          key: 'T1',
          page_views: 3,
          visits: 1,
        },
        {
          day: '2026-12-15',
          site: 'app' as const,
          kind: 'path' as const,
          key: '/analyze',
          page_views: 9,
          visits: 4,
        },
        {
          day: '2026-12-15',
          site: 'landing' as const,
          kind: 'referrer' as const,
          key: 'direct',
          page_views: 5,
          visits: 5,
        },
        {
          day: '2026-12-15',
          site: 'app' as const,
          kind: 'device' as const,
          key: 'desktop',
          page_views: 15,
          visits: 6,
        },
      ],
      truncated: false,
    };
    const withWeb = { ...data, web };
    beforeEach(() => window.history.replaceState(null, '', '/'));

    it('shows page views, countries and coverage on their own tab', () => {
      const page = mount(withWeb);
      page.querySelector<HTMLButtonElement>('#tab-web')!.click();
      expect(page.querySelector<HTMLElement>('#panel-web')?.hidden).toBe(false);
      expect(page.querySelector('h1')?.textContent).toBe('Web traffic');
      const stats = page.querySelector('#metrics')?.textContent ?? '';
      expect(stats).toContain('Page views37');
      expect(stats).toContain('Visits19');
      expect(stats).toContain('Countries2');
      expect(page.querySelector('#web-countries')?.textContent).toContain('Brazil');
      expect(page.querySelector('#web-countries')?.textContent).toContain('Tor network');
      expect(page.querySelector('#web-pages')?.textContent).toContain('/analyze');
      expect(page.querySelector('#web-referrers')?.textContent).toContain('Direct');
      expect(page.querySelector('#web-devices')?.textContent).toContain('Desktop');
      expect(page.querySelector('#status')?.textContent).toContain(
        '2 days of page views since Dec 14',
      );
      expect(page.querySelector('#chart-title')?.textContent).toBe('Page views by day');
      expect(page.querySelector('#web-about')?.textContent).toContain('not a unique person');
      expect(page.querySelector('#web-about')?.textContent).toContain(
        'Visitors who opt out of optional analytics or send Global Privacy Control are still included',
      );
      expect(page.querySelector('#web-about')?.textContent).toContain(
        'only browsers that block or do not run the script are not counted',
      );
    });

    it('treats days the nightly job has not reached as unknown, not zero', () => {
      const page = mount(withWeb);
      page.querySelector<HTMLButtonElement>('#tab-web')!.click();
      // Dec 13 has no page-view day, Dec 14 and 15 do: only unreconciled days get the hatch.
      expect(page.querySelectorAll('#chart svg rect.missing-mark')).toHaveLength(1);
      expect(page.querySelector('#daily-table')?.textContent).toContain('Missing');
    });

    it('drills into a country and links the top countries from the overview', () => {
      const page = mount(withWeb);
      expect(page.querySelector('#web-overview')?.textContent).toContain('Brazil');
      page.querySelector<HTMLButtonElement>('#tab-web')!.click();
      page.querySelector<HTMLButtonElement>('#web-countries button')!.click();
      expect(page.querySelector('#chart-title')?.textContent).toBe('Brazil page views by day');
    });

    it('explains when the page-view tables are not set up or hold nothing yet', () => {
      const off = mount(data);
      off.querySelector<HTMLButtonElement>('#tab-web')!.click();
      expect(off.querySelector('#web-countries')?.textContent).toContain('not set up');
      expect(off.querySelector('#status')?.textContent).toContain('Page-view tables not set up');
      expect(off.querySelector('#metrics')?.textContent).toContain('N/A');
      const empty = mount({
        ...data,
        web: { available: true, days: [], daily: [], breakdowns: [], truncated: false },
      });
      empty.querySelector<HTMLButtonElement>('#tab-web')!.click();
      expect(empty.querySelector('#web-countries')?.textContent).toContain('three hours');
      expect(empty.querySelector('#status')?.textContent).toContain('No page-view days');
    });

    it('points the exports at the page-view data on that tab', () => {
      const page = mount(withWeb);
      expect(page.querySelector<HTMLAnchorElement>('#csv')?.getAttribute('href')).not.toContain(
        'dataset',
      );
      page.querySelector<HTMLButtonElement>('#tab-web')!.click();
      expect(page.querySelector<HTMLAnchorElement>('#csv')?.getAttribute('href')).toContain(
        'dataset=web',
      );
    });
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
      web: { available: false, days: [], daily: [], breakdowns: [], truncated: false },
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
