import { expect, test } from '@playwright/test';

/**
 * The hold's place clamp against a layout change under it: a banner taller than the rounding of the
 * zoomed page appears and disappears while a card is held, and the card must stay put and the page
 * must not scroll past its bottom. The fixture's body margin is none and its `html` is zoomed
 * 1.25, so the card's geometry comes out fractional; the browser may round its own scroll offset or
 * the bottom bound, and both are logged below so the test measures the rounding, not the browser's.
 */

const PAGE = '/e2e/hold-place-fixture.html';

test('hold keeps its card in place across a clamp after the layout changes', async ({ page }) => {
  test.skip(
    process.env.E2E_PREVIEW === '1',
    'The fixture page is not part of the production preview',
  );

  await page.goto(PAGE);

  // A 62.4px banner beside `main`, made before the hold, so the layout the card is held against
  // changes underneath it.
  await page.evaluate(() => {
    const banner = document.createElement('div');
    banner.id = 'hold-clamp-banner';
    banner.style.height = '62.4px';
    banner.textContent = 'Banner';
    document.getElementById('main')!.before(banner);
  });

  // The real bottom, which the browser clamps the scroll to whatever the document can reach.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const before = await page.evaluate(() => ({
    top: document.querySelector('article')!.getBoundingClientRect().top,
    scrollY: window.scrollY,
  }));

  // A user action, so the hold begins as it does for a visitor.
  await page.getByRole('button', { name: 'Hold card' }).click();

  // The banner goes away with no pointer event: only the layout changed.
  await page.evaluate(() => document.getElementById('hold-clamp-banner')?.remove());
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
      ),
  );

  const after = await page.evaluate(() => ({
    top: document.querySelector('article')!.getBoundingClientRect().top,
    scrollY: window.scrollY,
    bound: document.documentElement.scrollHeight - window.innerHeight,
    rounded: Math.round(document.documentElement.scrollHeight - window.innerHeight),
  }));

  // What the reviewer sees: where the scroll landed, where the bottom is, and how far the scroll is
  // from it before and after the clamp.
  console.log(
    `[hold-clamp] y=${after.scrollY} bound=${after.bound} (rounded ${after.rounded}) ` +
      `fractional difference=${after.scrollY - after.bound} before y=${before.scrollY} ` +
      `card top before=${before.top} after=${after.top}`,
  );

  // The clamp pulled the scroll back up: the page shrank, and the scroll followed it up.
  expect(after.scrollY).toBeLessThan(before.scrollY);
  // It stayed at the bottom, within a pixel of it.
  expect(Math.abs(after.rounded - after.scrollY)).toBeLessThanOrEqual(1);
  // And the card held its place on the screen, within a pixel.
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);

  // The banner comes back, programmatically, with no pointer input: the hold must survive the clamp
  // a second time.
  await page.evaluate(() => {
    const banner = document.createElement('div');
    banner.id = 'hold-clamp-banner';
    banner.style.height = '62.4px';
    banner.textContent = 'Banner';
    document.getElementById('main')!.before(banner);
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
      ),
  );

  const restored = await page.evaluate(() => ({
    top: document.querySelector('article')!.getBoundingClientRect().top,
    scrollY: window.scrollY,
  }));
  console.log(
    `[hold-clamp] after reinsert y=${restored.scrollY} card top=${restored.top} ` +
      `fractional difference from card=${restored.top - before.top}`,
  );
  expect(Math.abs(restored.top - before.top)).toBeLessThanOrEqual(1);
});
