import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('analytics consent is non-blocking and remembered on reload', async ({ page }) => {
  test.skip(process.env.E2E_PREVIEW === '1', 'Analytics are inactive in the production preview');
  await page.goto('/guide/saving');
  const bar = page.getByRole('region', { name: 'Analytics preferences' });
  await expect(bar).toBeVisible();
  const allow = bar.getByRole('button', { name: 'Allow optional analytics' });
  const essential = bar.getByRole('button', { name: 'Essential only' });
  expect(await allow.getAttribute('class')).toBe(await essential.getAttribute('class'));
  await expect(allow).not.toBeFocused();
  await expect(essential).not.toBeFocused();
  await page.getByRole('button', { name: /^Storage:/ }).click();
  await expect(page.getByRole('dialog', { name: 'Storage' })).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Storage' })
    .getByRole('button', { name: 'Close', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Storage' })).not.toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await essential.click();
  expect(await page.evaluate(() => localStorage.getItem('layerbench:analytics:app'))).toBe(
    'essential',
  );
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
  await page.reload();
  await expect(bar).toHaveCount(0);
});
