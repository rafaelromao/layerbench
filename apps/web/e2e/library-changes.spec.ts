import { expect, type Page, test } from '@playwright/test';

/** How far the page is wider than the screen. A phone must never scroll sideways. */
function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

const PULL = 'https://github.com/rafaelromao/layerbench/pull/100';

/**
 * Someone signed in, a maintainer or not. GitHub and the sign-in server are stood in for, so
 * nothing leaves: a proposal and a maintainer's change answer with a pull request.
 */
async function signedIn(page: Page, maintainer: boolean) {
  // The sealed session the browser keeps once signed in, which every request to the server carries.
  await page.addInitScript(() => localStorage.setItem('layerbench:github-session', 'sealed'));
  const answer = {
    available: true,
    signedIn: true,
    login: 'someone',
    maintainer,
    token: 'not-a-token',
    expiresAt: Date.now() + 3600_000,
    clientId: 'Iv1.not-a-client',
  };
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) }),
  );
  for (const route of ['propose', 'maintain']) {
    await page.route(`**/api/auth/${route}`, (r) =>
      r.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ url: PULL }),
      }),
    );
  }
  // One gist per collection, with real read-after-write semantics. Returning empty files or the
  // same id for layouts and proposals makes successful saves look missing to the sync code.
  const gists = new Map<string, { id: string; files: Record<string, { content: string }> }>();
  await page.route('https://api.github.com/**', (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (pathname === '/gists' && method === 'GET') return json([...gists.values()]);
    if (pathname === '/gists' && method === 'POST') {
      const { files } = request.postDataJSON() as { files: Record<string, { content: string }> };
      const id = String(gists.size + 1);
      const gist = { id, files };
      gists.set(id, gist);
      return json(gist, 201);
    }
    if (pathname.startsWith('/gists/')) {
      const gist = gists.get(pathname.slice('/gists/'.length));
      if (!gist) return json({ message: 'Not found' }, 404);
      if (method === 'PATCH') {
        const { files } = request.postDataJSON() as {
          files: Record<string, { content: string } | null>;
        };
        for (const [name, file] of Object.entries(files)) {
          if (file === null) delete gist.files[name];
          else gist.files[name] = file;
        }
      }
      return json(gist);
    }
    if (pathname === '/repos/rafaelromao/layerbench/pulls/100') {
      return json({ state: 'open', merged: false });
    }
    return json([]);
  });
  return gists;
}

test("a maintainer's Delete and Promote are on the cards, and nobody else's", async ({ page }) => {
  await signedIn(page, false);
  await page.goto('/library');
  await expect(
    page.getByRole('button', { name: /^Storage: this browser and GitHub/ }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dvorak', level: 3 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Dvorak from the Library' })).toHaveCount(0);

  await signedIn(page, true);
  await page.reload();
  const remove = page.getByRole('button', { name: 'Delete Dvorak from the Library' });
  await expect(remove).toBeVisible();
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete Dvorak' });
  await dialog.getByRole('button', { name: 'Open the pull request' }).click();
  await expect(dialog.getByRole('link', { name: PULL })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('Save on a bundled layout offers to propose the change, and links its pull request', async ({
  page,
}) => {
  const gists = await signedIn(page, false);
  await page.goto('/analyze?layout=colemak&corpus=en-general');
  await expect(
    page.getByRole('button', { name: /^Storage: this browser and GitHub/ }),
  ).toBeVisible();
  await page
    .getByRole('region', { name: 'Layout' })
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Save Colemak' });
  await expect(dialog.getByRole('button', { name: 'Save a copy' })).toBeVisible();
  const proposed = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/auth/propose',
  );
  await dialog.getByRole('button', { name: 'Propose change' }).click();
  expect((await proposed).postDataJSON()).toMatchObject({
    session: 'sealed',
    target: { kind: 'bundled', id: 'colemak' },
    layout: { id: 'colemak' },
  });
  await expect(dialog.getByRole('link', { name: PULL })).toBeVisible();
  const saved = [...gists.values()];
  const layouts = saved.find((gist) => 'layouts.index.json' in gist.files);
  const proposals = saved.find((gist) => 'proposals.index.json' in gist.files);
  expect(layouts).toBeDefined();
  expect(proposals).toBeDefined();
  expect(layouts?.id).not.toBe(proposals?.id);
  const proposal = Object.entries(proposals?.files ?? {}).find(
    ([name]) => name.startsWith('proposals.') && name !== 'proposals.index.json',
  );
  expect(JSON.parse(proposal?.[1].content ?? 'null')).toMatchObject({
    target: { kind: 'bundled', id: 'colemak' },
    url: PULL,
  });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
