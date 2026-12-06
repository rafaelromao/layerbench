import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const blob = readFileSync(
  new URL('../../../packages/core/golden/inline-magic-romak.txt', import.meta.url),
  'utf8',
).trim();
const inline = encodeURIComponent(`inline:${blob}`);

test('signed-out readers open a custom Analyze snapshot and can refresh and go back', async ({
  page,
}) => {
  let requests = 0;
  await page.route('**/api/share/xPt0aO', async (route) => {
    requests++;
    await route.fulfill({
      json: { target: `/analyze?corpus=en-general&share=1#layout=${inline}` },
    });
  });
  await page.goto('/library?sample=1000');
  await page.goto('/?share=xPt0aO&utm=discard');
  await expect(page).toHaveURL(/\/analyze\?/);
  await expect(page.getByRole('button', { name: 'Short link' })).toBeVisible();
  expect(new URL(page.url()).hash).toContain('layout=inline%3A');
  expect(page.url()).not.toContain('utm=');
  await page.reload();
  await expect(page).toHaveURL(/\/analyze\?/);
  expect(requests).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/library/);
});

test('signed-out readers open two-layout Compare snapshots', async ({ page }) => {
  await page.route('**/api/share/Ab43Kd', (route) =>
    route.fulfill({
      json: { target: `/compare?corpus=en-general&share=1#b=${inline}&layout=${inline}` },
    }),
  );
  await page.goto('/?share=Ab43Kd');
  await expect(page).toHaveURL(/\/compare\?/);
  await expect(page.getByRole('button', { name: 'Short link' })).toBeVisible();
  const hash = new URLSearchParams(new URL(page.url()).hash.slice(1));
  expect(hash.get('layout')).toMatch(/^inline:/);
  expect(hash.get('b')).toMatch(/^inline:/);
});

test('regular routes and GitHub callbacks do not resolve homepage codes', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/share/**', async (route) => {
    requests++;
    await route.abort();
  });
  await page.goto('/?code=github-code&state=github-state&share=xPt0aO');
  await expect(page).toHaveURL(/\/library/);
  expect(new URL(page.url()).search).toBe('');
  await page.goto('/guide?share=xPt0aO');
  await expect(page).toHaveURL(/\/guide/);
  await page.goto('/no-such-page?share=xPt0aO');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect(requests).toBe(0);
});
