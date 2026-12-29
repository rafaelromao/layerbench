import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * The link on an exported image, in a real browser: what the card prints, what the preview, the
 * copy and the download each carry, and what a short link made on Link costs. The
 * sharing server and the sign-in server are stood in for, so nothing leaves: the stand-ins count
 * the requests, which is what "one link, one charge" means.
 */

// These bundled layouts need no live community catalog.
test.beforeEach(async ({ page }) => {
  await page.route('**/layerbench-data/community/index.json', (route) =>
    route.fulfill({ json: { layouts: [] } }),
  );
});

const ANALYZE = '/analyze?layout=magic-romak&corpus=en-general&sample=10000&heat=usage';
const COMPARE = '/compare?layout=qwerty&b=graphite&corpus=en-general&sample=10000&heat=usage';

/** The card is 1200 pixels wide, its padding 48 on each side, its PNG twice that. */
const CARD = 1200;
const PAD = 48;

const CONSENT = 'I agree to publish this view. Anyone with the link can open it.';
const PRINT = 'Include link';

/** What the browser says is wrong with the page: errors, and a policy that refused something. */
function problems(page: Page): string[] {
  const found: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /content security policy|refused to/i.test(m.text())) {
      found.push(`${m.type()}: ${m.text()}`);
    }
  });
  page.on('pageerror', (e) => found.push(`pageerror: ${e.message}`));
  return found;
}

/** The requests that ask the sharing server for a short link, the target each one is for. */
type Posts = { target: string; key: string }[];

/** Someone signed in, and a sharing server that makes a link on each request, after `delay`. */
async function signedIn(page: Page, ids: string[], delay = 0): Promise<Posts> {
  const posts: Posts = [];
  await page.addInitScript(() => localStorage.setItem('layerbench:github-session', 'sealed'));
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        available: true,
        signedIn: true,
        login: 'someone',
        accountId: 7,
        token: 'not-a-token',
        expiresAt: Date.now() + 3600_000,
        clientId: 'Iv1.not-a-client',
      }),
    }),
  );
  // GitHub, as for someone with nothing of their own saved there yet.
  await page.route('https://api.github.com/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/api/share', async (route) => {
    const body = route.request().postDataJSON() as { target: string; idempotencyKey: string };
    const id = ids[posts.length];
    posts.push({ target: body.target, key: body.idempotencyKey });
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id }),
    });
  });
  return posts;
}

/** Every request to make a short link, whoever makes it: for a page that must make none. */
function watchShares(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/share') {
      asked.push(request.url());
    }
  });
  return asked;
}

/** The card the dialog previews, as the SVG text it is made of. */
async function previewSvg(page: Page): Promise<string> {
  const src = await page.getByRole('img', { name: /Preview of the image/ }).getAttribute('src');
  expect(src, 'the preview is a data address, the only image the policy allows').toMatch(
    /^data:image\/svg\+xml/,
  );
  return decodeURIComponent((src ?? '').slice((src ?? '').indexOf(',') + 1));
}

/** Open the dialog once the button is on, and wait for the picture it makes first. */
async function openExport(page: Page): Promise<Locator> {
  const open = page.getByRole('button', { name: 'Share' });
  await expect(open).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Export image' })).toHaveCount(0);
  await open.click();
  await page.getByRole('tab', { name: 'Image', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share' });
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  return dialog;
}

/** Save the PNG the dialog offers. */
async function download(page: Page, dialog: Locator): Promise<Buffer> {
  const button = dialog.getByRole('button', { name: 'Download PNG' });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  const [saved] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return readFile(await saved.path());
}

/** A change to the layout that is saved nowhere. */
async function rename(page: Page, name: string): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Name', exact: true }).first();
  await field.fill(name);
  await field.press('Tab');
  await expect(page.getByTitle('Unsaved changes', { exact: true })).toBeVisible();
}

/** Press Create in a short link's control, once the view is one only a short link reaches. */
async function createShortLink(scope: Locator): Promise<void> {
  await scope.getByLabel(CONSENT).check();
  await scope.getByRole('button', { name: 'Create short link' }).click();
}

/**
 * What a PNG holds, as the browser decodes it: its size, and a hash of every pixel the panel
 * paints. The clipboard may re-encode what it is given, so the bytes are not what is compared.
 */
type Pixels = { width: number; height: number; hash: number; opaque: number };

const FINGERPRINT = async (source: string | null): Promise<Pixels> => {
  const blob =
    source === null
      ? await (async () => {
          const [item] = await navigator.clipboard.read();
          return (item as ClipboardItem).getType('image/png');
        })()
      : await (await fetch(`data:image/png;base64,${source}`)).blob();
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  let hash = 2166136261;
  let opaque = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    opaque++;
    for (let c = 0; c < 3; c++) hash = Math.imul(hash ^ (data[i + c] as number), 16777619) >>> 0;
  }
  return { width: img.width, height: img.height, hash, opaque };
};

const pixelsOf = (page: Page, png: Buffer): Promise<Pixels> =>
  page.evaluate(FINGERPRINT, png.toString('base64'));

const clipboardPixels = (page: Page): Promise<Pixels> => page.evaluate(FINGERPRINT, null);

/** Where the card prints its link: the text, its box and its size, in the card's own pixels. */
type Printed = { text: string; x: number; y: number; width: number; height: number; size: number };

async function printedLink(page: Page, svg: string): Promise<Printed> {
  return page.evaluate((markup) => {
    const holder = document.createElement('div');
    holder.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
    holder.innerHTML = markup;
    document.body.append(holder);
    try {
      const found = [...holder.querySelectorAll('text')].filter((t) =>
        /^https?:\/\//.test(t.textContent ?? ''),
      );
      if (found.length !== 1) throw new Error(`${found.length} addresses printed, not one`);
      const el = found[0] as SVGTextElement;
      const box = el.getBBox();
      return {
        text: el.textContent ?? '',
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        size: Number(el.getAttribute('font-size')),
      };
    } finally {
      holder.remove();
    }
  }, svg);
}

/** How many pixels of a PNG's region, given in the card's pixels, differ from the region's own ground. */
async function inkIn(
  page: Page,
  png: Buffer,
  region: { x: number; y: number; width: number; height: number },
): Promise<number> {
  return page.evaluate(
    async ({ base64, r, card }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const scale = img.width / card;
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(img, 0, 0);
      const x = Math.floor(r.x * scale);
      const y = Math.floor(r.y * scale);
      const { data } = ctx.getImageData(
        x,
        y,
        Math.ceil(r.width * scale),
        Math.ceil(r.height * scale),
      );
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        const far = [0, 1, 2].some(
          (c) => Math.abs((data[i + c] as number) - (data[c] as number)) > 24,
        );
        if (far) ink++;
      }
      return ink;
    },
    { base64: png.toString('base64'), r: region, card: CARD },
  );
}

test('the whole link is printed on the card, and the preview, the copy and the download agree', async ({
  page,
  context,
}) => {
  test.slow();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const found = problems(page);
  const asked = watchShares(page);
  await page.goto(`${ANALYZE}&layer=1`);
  const dialog = await openExport(page);

  // Nothing is printed, and nothing asked for, until the person says so.
  const print = dialog.getByRole('checkbox', { name: PRINT });
  await expect(print).not.toBeChecked();
  expect(await previewSvg(page)).not.toMatch(/>https?:\/\//);
  const bare = await download(page, dialog);

  await print.check();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const svg = await previewSvg(page);
  const link = await printedLink(page, svg);
  // The address on the card is the address the dialog names, every character of it.
  await expect(dialog.getByText(link.text, { exact: true })).toBeVisible();
  const url = new URL(link.text);
  expect(url.searchParams.get('layer')).toBe('1');
  expect(url.searchParams.get('layout')).toBe('magic-romak');
  // A layout is shared, not the report: none of the sender's settings is in it.
  for (const setting of ['corpus', 'sample', 'heat', 'rules']) {
    expect(url.searchParams.has(setting), `${setting} is not in the link`).toBe(false);
  }

  // It fits: inside the card's padding, in a size that can be read.
  expect(link.x).toBeGreaterThanOrEqual(PAD - 1);
  expect(link.x + link.width).toBeLessThanOrEqual(CARD - PAD + 1);
  expect(link.size).toBeGreaterThanOrEqual(16);

  const saved = await download(page, dialog);
  expect(saved.equals(bare)).toBe(false);
  // In the picture itself, not only in the markup: ink where the link is, none in the margin.
  const row = { y: link.y - 2, height: link.height + 4 };
  expect(await inkIn(page, saved, { x: link.x, width: link.width, ...row })).toBeGreaterThan(100);
  expect(
    await inkIn(page, saved, { x: CARD - PAD + 6, width: PAD - 18, ...row }),
    'nothing is drawn past the padding',
  ).toBe(0);

  // The image copied is the image downloaded.
  await dialog.getByRole('button', { name: 'Copy image', exact: true }).click();
  await expect.poll(() => clipboardPixels(page).catch(() => null)).not.toBeNull();
  expect(await clipboardPixels(page)).toEqual(await pixelsOf(page, saved));
  // A second download is the same picture.
  expect(await pixelsOf(page, await download(page, dialog))).toEqual(await pixelsOf(page, saved));

  expect(asked, 'a regular link is made and printed without asking a server').toEqual([]);
  expect(found).toEqual([]);

  // The address opens the view it was made for: its layer, on the reader's own settings.
  await page.goto(link.text);
  await expect(page.getByRole('group', { name: 'Layers' })).toContainText('Alpha 2', {
    timeout: 45_000,
  });
  const opened = new URL(page.url());
  expect(opened.searchParams.get('layer')).toBe('1');
  for (const setting of ['corpus', 'rules', 'sample', 'share']) {
    expect(opened.searchParams.has(setting)).toBe(false);
  }
});

test('Compare prints the pair as it is, A before B, and no setting', async ({ page }) => {
  test.slow();
  const found = problems(page);
  const asked = watchShares(page);
  await page.goto(COMPARE);
  const dialog = await openExport(page);
  await dialog.getByRole('checkbox', { name: PRINT }).check();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const link = await printedLink(page, await previewSvg(page));
  const url = new URL(link.text);
  // The pair as it was seen: Qwerty is A, the layout of the page, and Graphite is B.
  expect(url.pathname).toMatch(/compare/);
  expect(url.searchParams.get('layout')).toBe('qwerty');
  expect(url.searchParams.get('b')).toBe('graphite');
  for (const setting of ['corpus', 'sample', 'heat', 'rules']) {
    expect(url.searchParams.has(setting), `${setting} is not in the link`).toBe(false);
  }
  expect(link.x + link.width).toBeLessThanOrEqual(CARD - PAD + 1);
  expect(asked).toEqual([]);
  expect(found).toEqual([]);
});

test('the longest regular link of a bundled pair is printed whole, in a size that can be read', async ({
  page,
}) => {
  test.slow();
  const asked = watchShares(page);
  // The two longest bundled names, each on its second layer: the longest a regular link gets.
  await page.goto(
    '/compare?layout=hands-down-promethium&b=hands-down-vibranium&layerA=1&layerB=1&corpus=en-general&sample=10000&heat=usage',
  );
  const dialog = await openExport(page);
  await dialog.getByRole('checkbox', { name: PRINT }).check();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const link = await printedLink(page, await previewSvg(page));
  expect(link.text).toContain('hands-down-promethium');
  expect(link.text).toContain('hands-down-vibranium');
  expect(link.text.length).toBeLessThanOrEqual(140);
  expect(link.x).toBeGreaterThanOrEqual(PAD - 1);
  expect(link.x + link.width).toBeLessThanOrEqual(CARD - PAD + 1);
  expect(link.size).toBeGreaterThanOrEqual(16);
  expect(asked).toEqual([]);
});

test('a short link made on Link is the one Image prints, at no second charge', async ({ page }) => {
  test.slow();
  const found = problems(page);
  const posts = await signedIn(page, ['Ab3dE9']);
  await page.goto(ANALYZE);
  await rename(page, 'Magic Romak (shared)');

  await page.getByRole('button', { name: 'Share' }).click();
  const share = page.getByRole('dialog', { name: 'Share' });
  await createShortLink(share);
  await expect(share.getByRole('textbox', { name: 'Short link to copy' })).toHaveValue(
    /[?&]share=Ab3dE9$/,
  );
  expect(posts).toHaveLength(1);
  await share.getByRole('button', { name: 'Close', exact: true }).click();

  const dialog = await openExport(page);
  // The link is there to print, not to make again.
  await expect(dialog.getByRole('button', { name: 'Create short link' })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: PRINT }).check();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const link = await printedLink(page, await previewSvg(page));
  expect(link.text).toMatch(/[?&]share=Ab3dE9$/);
  expect(link.x + link.width).toBeLessThanOrEqual(CARD - PAD + 1);
  expect(await inkIn(page, await download(page, dialog), link)).toBeGreaterThan(100);
  expect(posts, 'the link already made is reused').toHaveLength(1);
  expect(found).toEqual([]);
});

test('a short link printed on Image is still available on Link, at no second charge', async ({
  page,
}) => {
  test.slow();
  const found = problems(page);
  const posts = await signedIn(page, ['Zq81Lm']);
  await page.goto(ANALYZE);
  await rename(page, 'Magic Romak (exported)');

  const dialog = await openExport(page);
  // Opening the dialog made nothing, and printed nothing.
  expect(posts).toHaveLength(0);
  expect(await previewSvg(page)).not.toMatch(/>https?:\/\//);
  await dialog.getByRole('tab', { name: 'Link' }).click();
  await createShortLink(dialog);
  await dialog.getByRole('tab', { name: 'Image' }).click();
  await dialog.getByLabel(PRINT).check();

  const print = dialog.getByRole('checkbox', { name: PRINT });
  await expect(print).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const link = await printedLink(page, await previewSvg(page));
  expect(link.text).toMatch(/[?&]share=Zq81Lm$/);
  expect(link.x + link.width).toBeLessThanOrEqual(CARD - PAD + 1);
  expect(posts).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Share' }).click();
  const share = page.getByRole('dialog', { name: 'Share' });
  await expect(share.getByRole('textbox', { name: 'Short link to copy' })).toHaveValue(
    /[?&]share=Zq81Lm$/,
  );
  await expect(share.getByRole('button', { name: 'Create short link' })).toHaveCount(0);
  expect(posts, 'the link already made is reused').toHaveLength(1);
  expect(found).toEqual([]);
});

test('a slow request survives a tab switch and the image can include the result', async ({
  page,
}) => {
  test.slow();
  const found = problems(page);
  const posts = await signedIn(page, ['Hk72Pq'], 2_500);
  await page.goto(ANALYZE);
  await rename(page, 'Magic Romak (slow)');

  const dialog = await openExport(page);
  const before = await download(page, dialog);
  await dialog.getByRole('tab', { name: 'Link' }).click();
  await dialog.getByLabel(CONSENT).check();
  const create = dialog.getByRole('button', { name: 'Create short link' });
  await create.dblclick();
  await expect(dialog.getByRole('button', { name: 'Creating…' })).toBeDisabled();

  await dialog.getByRole('tab', { name: 'Image' }).click();
  // While the link is made the image is the one it was: no link in the preview, none in the PNG.
  expect(await previewSvg(page)).not.toMatch(/>https?:\/\//);
  const during = await download(page, dialog);
  expect(await pixelsOf(page, during)).toEqual(await pixelsOf(page, before));

  // Then the link is made, printed, and the image is made again with it.
  const print = dialog.getByRole('checkbox', { name: PRINT });
  await print.check({ timeout: 15000 });
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const link = await printedLink(page, await previewSvg(page));
  expect(link.text).toMatch(/[?&]share=Hk72Pq$/);
  const after = await download(page, dialog);
  expect(await inkIn(page, after, link)).toBeGreaterThan(100);
  expect(await pixelsOf(page, after)).not.toEqual(await pixelsOf(page, before));
  expect(posts, 'one request, however many presses').toHaveLength(1);
  expect(found).toEqual([]);
});

test('an image made after an edit does not take the link of the layout before it', async ({
  page,
}) => {
  test.slow();
  const found = problems(page);
  const posts = await signedIn(page, ['Ab3dE9', 'Zq81Lm']);
  await page.goto(ANALYZE);
  await rename(page, 'Magic Romak (first)');

  let dialog = await openExport(page);
  await dialog.getByRole('tab', { name: 'Link' }).click();
  await createShortLink(dialog);
  await dialog.getByRole('tab', { name: 'Image' }).click();
  await dialog.getByLabel(PRINT).check();
  await expect(dialog.getByRole('checkbox', { name: PRINT })).toBeChecked();
  expect(posts).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  // The layout is not the one the link was made for.
  await rename(page, 'Magic Romak (second)');
  dialog = await openExport(page);
  await expect(dialog.getByRole('checkbox', { name: PRINT })).toHaveCount(0);
  await expect(dialog.getByText(/create a short link on the Link tab/)).toBeVisible();
  expect(await previewSvg(page)).not.toContain('Ab3dE9');
  expect(posts).toHaveLength(1);

  // Its own link is another one, and an image of it prints that one alone.
  await dialog.getByRole('tab', { name: 'Link' }).click();
  await createShortLink(dialog);
  await dialog.getByRole('tab', { name: 'Image' }).click();
  await dialog.getByLabel(PRINT).check();
  await expect(dialog.getByRole('checkbox', { name: PRINT })).toBeChecked();
  expect(posts).toHaveLength(2);
  expect(posts[1]?.target).not.toBe(posts[0]?.target);
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  const svg = await previewSvg(page);
  expect((await printedLink(page, svg)).text).toMatch(/[?&]share=Zq81Lm$/);
  expect(svg).not.toContain('Ab3dE9');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  // What the sender's settings are is not what a link is of: a new heat asks for no new link.
  await page.getByLabel('Heat', { exact: true }).first().selectOption({ index: 1 });
  dialog = await openExport(page);
  await expect(dialog.getByRole('button', { name: 'Create short link' })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: PRINT }).check();
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({
    timeout: 30_000,
  });
  expect((await printedLink(page, await previewSvg(page))).text).toMatch(/[?&]share=Zq81Lm$/);
  expect(posts).toHaveLength(2);
  expect(found).toEqual([]);
});

test('signed out, an edited layout is exported without a link, and nothing is asked', async ({
  page,
}) => {
  test.slow();
  const found = problems(page);
  const asked = watchShares(page);
  // The sign-in server answers: nobody is signed in.
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ available: true, signedIn: false }),
    }),
  );
  await page.goto(ANALYZE);
  await rename(page, 'Magic Romak (signed out)');

  const dialog = await openExport(page);
  await expect(dialog.getByRole('checkbox', { name: PRINT })).toHaveCount(0);
  // Nothing to create with, nobody signed in: the dialog says how to, and the image is still saved.
  await expect(dialog.getByRole('button', { name: 'Create short link' })).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'Link' }).click();
  await expect(dialog.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible();
  await dialog.getByRole('tab', { name: 'Image' }).click();
  expect(await previewSvg(page)).not.toMatch(/>https?:\/\//);
  const png = await download(page, dialog);
  expect(png.subarray(0, 4).toString('latin1')).toBe('\x89PNG');
  expect(asked).toEqual([]);
  expect(found).toEqual([]);
});
