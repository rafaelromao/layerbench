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
      json: { target: `/analyze?share=1#layout=${inline}` },
    });
  });
  await page.goto('/library?sample=1000');
  await page.goto('/?share=xPt0aO&utm=discard');
  await expect(page).toHaveURL(/\/analyze[?#]/);
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  expect(new URL(page.url()).hash).toContain('layout=inline%3A');
  // The reader opens it on their own settings: nothing of the sender's, and no marker, is kept.
  expect(page.url()).not.toContain('utm=');
  expect(page.url()).not.toContain('share=');
  expect(page.url()).not.toContain('corpus=');
  await page.reload();
  await expect(page).toHaveURL(/\/analyze[?#]/);
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  expect(requests).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/library/);
});

test('signed-out readers open two-layout Compare snapshots', async ({ page }) => {
  await page.route('**/api/share/Ab43Kd', (route) =>
    route.fulfill({
      json: { target: `/compare?share=1#b=${inline}&layout=${inline}` },
    }),
  );
  await page.goto('/?share=Ab43Kd');
  await expect(page).toHaveURL(/\/compare[?#]/);
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  expect(page.url()).not.toContain('share=');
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

test('a share link with an unknown field opens nothing and says so', async ({ page }) => {
  await page.route('**/api/share/Zz9yX8', (route) =>
    route.fulfill({ json: { target: '/analyze?unexpected=x&layout=qwerty&share=1' } }),
  );
  await page.goto('/?share=Zz9yX8');
  await expect(page.getByRole('heading', { name: 'Invalid share link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share link' })).toHaveCount(0);

  await page.goto('/analyze?unexpected=x&layout=qwerty&share=1');
  await expect(page.getByRole('alert')).toContainText(/unsupported fields/i);
  await expect(page.getByRole('button', { name: 'Share link' })).toHaveCount(0);
});

test('a legacy inline share opens and its address works in another browser context', async ({
  page,
  browser,
}) => {
  await page.goto(`/analyze?corpus=en-general&share=1#layout=${inline}`);
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  const copied = new URL(page.url());
  expect(copied.searchParams.has('share')).toBe(false);
  expect(copied.searchParams.has('corpus')).toBe(false);
  expect(copied.hash).toBe(`#layout=${inline}`);
  const reader = await browser.newPage();
  try {
    await reader.goto(copied.href);
    await expect(reader.getByRole('button', { name: 'Share link' })).toBeVisible();
    expect(new URL(reader.url()).hash).toBe(copied.hash);
  } finally {
    await reader.close();
  }
});
