import { expect, type Page, test } from '@playwright/test';

async function openLibrary(page: Page): Promise<void> {
  const menu = page.getByText('Menu', { exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await page.locator('header details .menu').getByRole('link', { name: 'Library' }).click();
    return;
  }
  await page.getByRole('link', { name: 'Library' }).click();
}

/** A signed-out reader opens a public path directly and reloads it, with no Worker involved. */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());
  // No community layouts: the branch answers an empty index.
  await page.route('https://raw.githubusercontent.com/**', (route) =>
    route.fulfill({ json: { layouts: [] } }),
  );
});

test('a layout path opens Analyze with the link defaults, with or without the slash', async ({
  page,
}) => {
  await page.goto('/library?corpus=en-general&sample=100000');
  for (const path of ['/layout/magic-romak/', '/layout/magic-romak']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);
    await page.reload();
    await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);
  }
});

test('Back and Forward restore a layout opened from a public address', async ({ page }) => {
  await page.goto('/layout/magic-romak/');
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);
  await openLibrary(page);
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.getByRole('button', { name: 'New layout' }).click();
  await page.getByLabel('New layout name').fill('History Draft');
  await page.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);

  await page.goBack();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);

  await page.goForward();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await expect(page).toHaveURL(/\/library(?:\?.*)?$/);
  await page.goForward();
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);
});

test('ordered public Compare survives reload and keeps its internal query address', async ({
  page,
}) => {
  await page.goto('/compare/magic-romak/graphite/');
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect(page).toHaveURL(/\/compare\?b=graphite&layout=magic-romak$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
  await expect(page).toHaveURL(/\/compare\?b=graphite&layout=magic-romak$/);
});

test('explicit Share keeps analysis settings in the interactive address', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => sessionStorage.setItem('copied-share', text),
      },
    });
  });
  await page.route('**/preview/manifest.json', (route) =>
    route.fulfill({
      json: {
        version: 1,
        app: 'app',
        community: 'community',
        renderer: 'renderer',
        layouts: ['magic-romak'],
        compares: [],
        aliases: {},
        images: {},
        pages: 1,
      },
    }),
  );
  await page.goto('/analyze?layout=magic-romak&corpus=pt-br-general&sample=20000&heat=effort');
  await page.getByRole('button', { name: 'Share link' }).click();
  await expect(page.getByText(/Copied the public link/)).toBeVisible();

  expect(new URL(page.url()).pathname).toBe('/analyze');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    layout: 'magic-romak',
    corpus: 'pt-br-general',
    sample: '20000',
    heat: 'effort',
  });
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('copied-share')))
    .toBe('https://layerbench.github.io/layout/magic-romak/');
});

test('a compare path keeps the order, and a layout can meet itself', async ({ page }) => {
  await page.goto('/compare/magic-romak/graphite/');
  await expect(page).toHaveURL(/\/compare\?b=graphite&layout=magic-romak$/);
  await page.goto('/compare/graphite/magic-romak');
  await expect(page).toHaveURL(/\/compare\?b=magic-romak&layout=graphite$/);
  await page.goto('/compare/qwerty/qwerty/');
  await expect(page).toHaveURL(/\/compare\?b=qwerty&layout=qwerty$/);
});

test('a layout nobody publishes says so', async ({ page }) => {
  await page.goto('/layout/community:gone/');
  await expect(page.getByRole('heading', { name: 'Layout not found' })).toBeVisible();
  await expect(page).toHaveURL(/\/layout\/community:gone\/$/);
});

test('the ordinary routes are left as they are', async ({ page }) => {
  await page.goto('/analyze?layout=qwerty&layer=1');
  await expect(page).toHaveURL(/layout=qwerty&layer=1|layer=1&layout=qwerty/);
  await page.goto('/guide/analyzing#metrics');
  await expect(page).toHaveURL(/\/guide\/analyzing#metrics$/);
});
