// Network-isolated production build rehearsal. No Cloudflare account or credentials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { publishLanding } from '../../../worker/analytics/landing.mjs';

const app = 'https://layerbench.github.io';
const landing = 'https://rafaelromao.github.io';
const collector = 'https://layerbench-analytics-staging.rafaelromao.workers.dev';
const dist = resolve(import.meta.dirname, '../dist');
const site = resolve(import.meta.dirname, '../../../docs/site');
const html = readFileSync(`${dist}/index.html`, 'utf8');
assert(html.includes(`${collector}/api/analytics`), 'Build the staging variant first');
const original = readFileSync(`${site}/index.html`, 'utf8');
assert.equal(publishLanding(original, {}), original);
const published = publishLanding(original, {
  LANDING_ANALYTICS_ENABLED: 'true',
  VITE_ANALYTICS_ORIGIN: collector,
});
const browser = await chromium.launch({
  headless: !process.env.BRAVE,
  executablePath: process.env.BRAVE || undefined,
});
try {
  for (const width of [375, 1280]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 850 },
      serviceWorkers: 'block',
    });
    const calls = [],
      errors = [];
    ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
    await ctx.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.origin === collector) {
        const body = request.postData() ?? '';
        const headers = await request.allHeaders();
        if (
          url.pathname !== '/api/analytics' ||
          url.search ||
          headers.referer ||
          headers.cookie ||
          headers.authorization ||
          request.method() !== 'POST' ||
          /canary|private|https?:|[?#]/i.test(body)
        )
          errors.push('unexpected delivery');
        calls.push(...JSON.parse(body).events);
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      }
      if (url.pathname === '/api/auth/session') return route.fulfill({ json: { signedIn: false } });
      if (url.origin === 'https://raw.githubusercontent.com') return route.fulfill({ status: 404 });
      if (![app, landing].includes(url.origin)) {
        errors.push('unexpected external host');
        return route.abort();
      }
      const root = url.origin === landing ? site : dist;
      if (request.resourceType() === 'document')
        return route.fulfill({ contentType: 'text/html', body: root === site ? published : html });
      const file = resolve(root, `.${url.pathname.replace(/^\/layerbench\//, '/')}`);
      if (!file.startsWith(root + sep)) return route.abort();
      try {
        return await route.fulfill({ path: file });
      } catch {
        return route.abort();
      }
    });
    const page = await ctx.newPage();
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'globalPrivacyControl', {
        configurable: true,
        value: false,
      }),
    );
    const visit = async (url) => page.goto(url, { waitUntil: 'networkidle' });
    const flush = async () =>
      page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    const names = () => calls.map((e) => e.name);
    await visit(`${app}/guide/saving/?private=canary#canary`);
    await page.getByRole('button', { name: 'Allow optional analytics' }).click();
    await flush();
    await expect.poll(names).toEqual(['app_opened', 'feature_opened']);
    calls.length = 0;
    await visit(`${app}/compare/?layout=qwerty&b=romak&private=canary#canary`);
    await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
    await flush();
    await expect.poll(names).toContain('comparison_opened');
    assert.equal(names().filter((n) => n === 'comparison_opened').length, 1);
    assert(names().includes('page_loaded'));
    calls.length = 0;
    await visit(`${app}/guide/saving/`);
    await page.getByRole('button', { name: /^Storage:/ }).click();
    // The essential counts have no switch; only the optional tier can be withdrawn.
    await expect(page.getByRole('checkbox', { name: /Essential/ })).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Optional product analytics' }).click();
    await flush();
    await expect.poll(names).toEqual(['app_opened', 'feature_opened']);
    calls.length = 0;
    await visit(`${landing}/layerbench/?private=canary#canary`);
    await expect.poll(names).toEqual(['landing_opened']);
    await page.locator('#analytics-allow').click();
    const cta = page.locator('a[data-cta=guide]').first();
    await cta.evaluate((link) => link.addEventListener('click', (e) => e.preventDefault()));
    await cta.click();
    await expect.poll(names).toEqual(['landing_opened', 'landing_cta_clicked']);
    await expect(page.locator('#analytics-essential')).toHaveCount(0);
    await page.locator('#analytics-optional').click();
    await cta.click();
    await visit(`${landing}/unrelated/`);
    await expect(page.locator('#analytics-consent')).toBeHidden();
    // Global Privacy Control keeps the optional tier off, but not the essential counts.
    calls.length = 0;
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true }),
    );
    await visit(`${landing}/layerbench/`);
    await expect(page.locator('#analytics-optional')).toBeDisabled();
    await expect.poll(names).toEqual(['landing_opened']);
    await visit(`${app}/guide/saving/`);
    await expect(page.getByRole('button', { name: /^Storage:/ })).toBeVisible();
    await flush();
    await expect.poll(names).toEqual(['landing_opened', 'app_opened', 'feature_opened']);
    await ctx.close();
    assert.deepEqual(names(), ['landing_opened', 'app_opened', 'feature_opened']);
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: activation, optional withdrawal, mandatory essentials, isolation, GPC, payloads`,
    );
  }
} finally {
  await browser.close();
}
