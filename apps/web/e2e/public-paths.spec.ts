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
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);
  await openLibrary(page);
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.getByRole('button', { name: 'New layout' }).click();
  await page.getByLabel('New layout name').fill('History Draft');
  await page.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);

  await page.goBack();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(/\/analyze\?layout=magic-romak$/);

  await page.goForward();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await expect(page).toHaveURL(/\/library(?:\?.*)?$/);
  await page.goForward();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);
});

test('Back and Forward restore a renamed compact local layout', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('button', { name: 'New layout' }).click();
  await page.getByLabel('New layout name').fill('History Draft');
  await page.getByRole('button', { name: 'Create and edit' }).click();
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);

  await page
    .getByRole('region', { name: 'Layout' })
    .getByRole('button', { name: 'Save as copy' })
    .click();
  const saveCopy = page.getByRole('dialog', { name: /as a copy/ });
  await expect(saveCopy).toBeVisible();
  await saveCopy.getByRole('textbox', { name: 'Name of the copy' }).fill('History Compact');
  await saveCopy.getByRole('button', { name: 'Save copy' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Saved History Compact' }).first(),
  ).toBeVisible();
  await page.goto('/analyze?layout=custom:history-compact');
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true }).first()).toHaveValue(
    'History Compact',
  );

  const name = page.getByRole('textbox', { name: 'Name', exact: true }).first();
  await name.fill('History Renamed');
  await name.press('Tab');
  await page
    .getByRole('region', { name: 'Layout' })
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Saved History Renamed' }).first(),
  ).toBeVisible();
  await expect(name).toHaveValue('History Renamed');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true }).first()).toHaveValue(
    'History Renamed',
  );
  const localAddress = page.url();

  await openLibrary(page);
  await page.getByRole('link', { name: 'Analyze Magic Romak' }).click();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  const publicAddress = page.url();
  expect(new URL(page.url()).pathname).toBe('/analyze');
  expect(new URL(page.url()).searchParams.get('layout')).toBe('magic-romak');
  expect(new URL(page.url()).searchParams.get('corpus')).toBe('en-general');

  await page.goBack();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(localAddress);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true }).first()).toHaveValue(
    'History Renamed',
  );
  await expect
    .poll(() => page.evaluate(() => new URL(location.href).hash))
    .toMatch(/^#layout=inline%3A/);

  await page.goForward();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(publicAddress);
  expect(new URL(page.url()).pathname).toBe('/analyze');
  expect(new URL(page.url()).searchParams.get('layout')).toBe('magic-romak');
  expect(new URL(page.url()).searchParams.get('corpus')).toBe('en-general');
});

test('Back and Forward restore a pending edit and layer just like a fresh open', async ({
  page,
}) => {
  await page.goto('/layout/magic-romak/');
  const name = page.getByRole('textbox', { name: 'Name', exact: true }).first();
  await name.fill('History Pending');
  await name.press('Tab');
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next layer' }).click();
  await expect(page.getByRole('group', { name: 'Layers' })).toContainText('Alpha 2');
  // An edit names its local draft in the address at once, and its inline link 400 ms later.
  await expect(page).toHaveURL(/#layout=inline%3A/);

  const pendingAddress = page.url();
  expect(new URL(pendingAddress).searchParams.get('layer')).toBe('1');
  expect(new URL(pendingAddress).hash).toMatch(/^#layout=inline%3A/);

  await openLibrary(page);
  await page.goto('/layout/graphite/');
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(pendingAddress);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true }).first()).toHaveValue(
    'History Pending',
  );
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Layers' })).toContainText('Alpha 2');

  await page.goForward();
  await expect(page.getByRole('heading', { name: /Library/ })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();

  await page.goto(pendingAddress);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true }).first()).toHaveValue(
    'History Pending',
  );
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Layers' })).toContainText('Alpha 2');
});

test('Undo survives changing layers on the same layout reference', async ({ page }) => {
  await page.goto('/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000');
  await page.getByRole('button', { name: /^Key LHI:/ }).click();
  await page
    .getByRole('group', { name: 'Edit LHI' })
    .getByRole('button', { name: 'Swap with…' })
    .click();
  await page.getByRole('button', { name: /^Key LHM:/ }).click();
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toBeVisible();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeEnabled();
  await expect(page).toHaveURL(/#layout=inline%3A/);
  const layoutReference = new URL(page.url()).hash;
  expect(layoutReference).toMatch(/^#layout=inline%3A/);

  await page.getByRole('button', { name: 'Next layer' }).click();
  await expect(page.getByRole('group', { name: 'Layers' })).toContainText('Alpha 2');
  expect(new URL(page.url()).hash).toBe(layoutReference);

  await undo.click();
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toHaveCount(0);
});

test('Back and Forward restore Compare order and each selected layer', async ({ page }) => {
  const first = '/compare?layout=magic-romak&b=graphite&layerA=1&corpus=pt-br-general';
  const second = '/compare?layout=graphite&b=magic-romak&layerB=1&corpus=en-general';

  await page.goto(first);
  await expect(page.getByRole('group', { name: 'Layers of A' })).toContainText('Alpha 2');
  await page.goto(second);
  await expect(page.getByRole('group', { name: 'Layers of B' })).toContainText('Alpha 2');

  await page.goBack();
  await expect(page).toHaveURL(/\/compare\?/);
  expect(new URL(page.url()).searchParams.get('layout')).toBe('magic-romak');
  expect(new URL(page.url()).searchParams.get('b')).toBe('graphite');
  expect(new URL(page.url()).searchParams.get('layerA')).toBe('1');
  await expect(page.getByRole('group', { name: 'Layers of A' })).toContainText('Alpha 2');

  await page.goForward();
  expect(new URL(page.url()).searchParams.get('layout')).toBe('graphite');
  expect(new URL(page.url()).searchParams.get('b')).toBe('magic-romak');
  expect(new URL(page.url()).searchParams.get('layerB')).toBe('1');
  await expect(page.getByRole('group', { name: 'Layers of B' })).toContainText('Alpha 2');

  await page.reload();
  expect(new URL(page.url()).searchParams.get('layout')).toBe('graphite');
  expect(new URL(page.url()).searchParams.get('b')).toBe('magic-romak');
  expect(new URL(page.url()).searchParams.get('layerB')).toBe('1');
  await expect(page.getByRole('group', { name: 'Layers of B' })).toContainText('Alpha 2');
});

test('ordered public Compare survives reload and keeps its internal query address', async ({
  page,
}) => {
  await page.goto('/compare/magic-romak/graphite/');
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page).toHaveURL(/\/compare\?b=graphite&layout=magic-romak$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByLabel('Public link')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('copied-share'))).toBeNull();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();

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
