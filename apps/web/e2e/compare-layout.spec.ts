import { expect, type Locator, type Page, test } from '@playwright/test';

const COMPARE = '/compare?layout=qwerty&b=graphite&corpus=en-general&sample=10000&heat=effort';
/** A layout with one layer against one with several. */
const LAYERS = '/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=10000';

/** How far the page is wider than the screen. No width may scroll sideways. */
function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** What a tap reaches at the left, the middle and the right of the Settings button, by name. */
function settingsTaps(page: Page): Promise<(string | null)[]> {
  return page.evaluate(() => {
    const button = document.querySelector('button[aria-label="Settings"]');
    if (!button) return ['no Settings button'];
    // A phone's page may have scrolled past the bar: a tap reaches only what is on screen.
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect();
    return [0.2, 0.5, 0.8].map((f) => {
      const hit = document
        .elementFromPoint(box.left + box.width * f, box.top + box.height / 2)
        ?.closest('a, button');
      return hit?.getAttribute('aria-label') ?? hit?.textContent?.trim() ?? null;
    });
  });
}

test('heats both boards, and no width draws Settings under the Analyze links', async ({
  page,
  isMobile,
}) => {
  test.slow();
  await page.goto(COMPARE);
  const heated = (side: string) =>
    page
      .locator(`#kb-${side} .lb-key-cap`)
      .evaluateAll(
        (caps) =>
          caps.filter((cap) => /--lb-heat\) [1-9]/.test(cap.getAttribute('style') ?? '')).length,
      );
  await expect.poll(() => heated('A'), { timeout: 60_000 }).toBeGreaterThan(0);
  expect(await heated('B')).toBeGreaterThan(0);
  await expect(page.locator('.lb-heat-legend')).toBeVisible();

  // The Legend is one button, at the right of the Layouts heading, where its row has room, not a
  // heading under each board: it takes no row, and opens one popup of both sides' lists.
  const legend = page.getByRole('button', { name: 'Legend', exact: true });
  await expect(legend).toHaveCount(1);
  const [hb, lb] = await Promise.all(
    [page.getByRole('button', { name: 'Layouts', exact: true }), legend].map((it) =>
      it.boundingBox(),
    ),
  );
  expect(hb && lb).toBeTruthy();
  if (hb && lb) {
    expect(Math.abs(lb.y + lb.height / 2 - (hb.y + hb.height / 2))).toBeLessThan(hb.height);
    expect(lb.x).toBeGreaterThan(hb.x + hb.width);
  }
  await legend.click();
  const popup = page.getByRole('dialog', { name: 'Legend' });
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('region', { name: /^Legend of / })).toHaveCount(2);
  const box = await popup.locator('.modal-box').boundingBox();
  const size = page.viewportSize();
  expect(box && size && box.x >= 0 && box.x + box.width <= size.width + 1).toBe(true);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await popup.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(popup).toHaveCount(0);

  // A phone, and at a desk every width from where the bar stops being a grid, through those where
  // it wraps, to a wide screen: Settings is tapped where it is drawn, and nothing spills out.
  const widths = isMobile ? [320, 375] : [640, 660, 700, 744, 800, 840, 1024, 1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    expect
      .soft(await settingsTaps(page), `${width}px`)
      .toEqual(['Settings', 'Settings', 'Settings']);
  }
});

/** By its role: a control that is not drawn is not found, as a screen reader does not meet it. */
const swapButton = (page: Page) => page.getByRole('button', { name: 'Swap', exact: true });

/** The headings of the two cards, from the top of the page down (or from its left). */
const cards = (page: Page) => page.getByRole('heading', { name: /^[AB]: / });

/** Where an element is drawn. */
async function drawn(it: Locator) {
  const box = await it.boundingBox();
  if (!box) throw new Error('not drawn');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

/** What a tap at the middle of an element reaches, by its words. */
function tapped(it: Locator): Promise<string | undefined> {
  return it.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
    const box = el.getBoundingClientRect();
    return document
      .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      ?.closest('a, button')
      ?.textContent?.trim();
  });
}

test('has one Swap: under Export on a phone, beside it at a desk', async ({ page, isMobile }) => {
  await page.goto(COMPARE);
  await expect(cards(page)).toHaveText(['A: Qwerty', 'B: Graphite']);
  const swap = swapButton(page);
  const exportImage = page.getByRole('button', { name: 'Export image' });
  const heat = page.getByLabel('Heat', { exact: true });
  const words = page.locator('.lb-heat-legend p');

  // A phone's widths with a mouse too, where Export is smaller than a finger's.
  const widths = [320, 375, 412, 639, ...(isMobile ? [] : [640, 700, 768, 1024, 1280])];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const at = `${width}px`;
    await expect(swap, at).toHaveCount(1);
    const [button, exported, picker, text, heading] = await Promise.all(
      [swap, exportImage, heat, words, cards(page).first()].map(drawn),
    );
    if (!button || !exported || !picker || !text || !heading) throw new Error('not drawn');
    if (width < 640) {
      expect.soft(button.y, at).toBeGreaterThanOrEqual(exported.bottom);
      expect.soft(Math.abs(button.right - exported.right), at).toBeLessThan(1);
      expect.soft(button.x, at).toBeGreaterThanOrEqual(text.right);
      expect.soft(button.y, at).toBeLessThan(text.bottom);
      expect.soft(button.bottom, at).toBeGreaterThan(text.y);
      expect.soft(Math.min(button.width, button.height), at).toBeGreaterThanOrEqual(24);
      if (isMobile) expect.soft(Math.abs(button.height - exported.height), at).toBeLessThan(1);
    } else {
      expect.soft(button.right, at).toBeLessThanOrEqual(exported.x);
      expect.soft(Math.abs(button.y - exported.y), at).toBeLessThan(1);
      expect.soft(Math.abs(button.height - exported.height), at).toBeLessThan(1);
      // The row is one line, and Export ends it where it did: over the edge of the last card.
      expect.soft(button.y, at).toBeLessThan(picker.bottom);
      const layouts = await drawn(page.locator('section.card').last());
      expect.soft(Math.abs(exported.right - layouts.right), at).toBeLessThan(1);
    }
    expect.soft(await tapped(swap), at).toBe('Swap');
    expect.soft(await overflow(page), at).toBeLessThanOrEqual(0);
  }
});

/** Swipe a real finger over an element, from its middle, as the browser hears a touch screen. */
async function swipe(page: Page, on: Locator, dx: number): Promise<void> {
  await on.scrollIntoViewIfNeeded();
  const box = await drawn(on);
  const y = box.y + box.height / 2;
  const from = (page.viewportSize()?.width ?? 0) / 2 - dx / 2;
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await send('touchStart', from);
  for (let step = 1; step <= 8; step++) await send('touchMove', from + (dx * step) / 8);
  await send('touchEnd');
  await touch.detach();
}

test('Swap brings the other card first, and leaves the page where it was scrolled', async ({
  page,
}) => {
  test.slow();
  await page.goto(COMPARE);
  // Scored, so the page has its height before and after.
  await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
  const swap = swapButton(page);
  // Clear of the site's bar, which stays at the top: a click would scroll the page to reach under it.
  await swap.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 80));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);

  for (const order of [
    ['B: Graphite', 'A: Qwerty'],
    ['A: Qwerty', 'B: Graphite'],
  ]) {
    await swap.click();
    await expect(cards(page)).toHaveText(order);
    await expect(swap).toBeFocused();
    const [first, second] = await Promise.all([cards(page).first(), cards(page).last()].map(drawn));
    expect((first?.y ?? 0) + (first?.x ?? 0)).toBeLessThan((second?.y ?? 0) + (second?.x ?? 0));
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  }
});

test('Swap pressed from the keyboard, out of sight, does not scroll the page after a card', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a keyboard');
  test.slow();
  // One card under the other, with the desk's button.
  await page.setViewportSize({ width: 700, height: 800 });
  await page.goto(COMPARE);
  await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
  await swapButton(page).focus();
  await cards(page)
    .last()
    .evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 150));
  const scrolled = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Enter');
  await expect(cards(page)).toHaveText(['B: Graphite', 'A: Qwerty']);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  // Held for the swap alone: what the page does by itself afterwards is the browser's again.
  expect(await page.evaluate(() => document.documentElement.style.overflowAnchor)).toBe('');
});

test('a finger swiped over a card on a phone swaps the two, but on layers turns them', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a finger');
  test.slow();
  // Wide enough for both boards: neither pans.
  await page.setViewportSize({ width: 412, height: 800 });
  await page.goto(LAYERS);
  await expect(page.getByRole('table')).toBeVisible({ timeout: 60_000 });
  const swapped = ['B: Magic Romak', 'A: Qwerty'];
  const asOpened = ['A: Qwerty', 'B: Magic Romak'];
  const heading = (side: string) => page.getByRole('heading', { name: new RegExp(`^${side}: `) });

  await swipe(page, cards(page).first(), -200);
  await expect(cards(page)).toHaveText(swapped);
  // To the right too, on a heading and on a board, which Chrome would take for Back.
  await swipe(page, cards(page).last(), 200);
  await expect(cards(page)).toHaveText(asOpened);
  await swipe(page, page.locator('#kb-A'), 200);
  await expect(cards(page)).toHaveText(swapped);
  // Magic Romak is on top now: its board turns its own layers.
  const layers = page.getByRole('group', { name: 'Layers of B' });
  await swipe(page, page.locator('#kb-B'), -200);
  await expect(layers).toContainText('Alpha 2');
  await swipe(page, page.locator('#kb-B'), 200);
  await expect(layers).toContainText('Alpha 1');
  await expect(cards(page)).toHaveText(swapped);
  await swipe(page, cards(page).first(), 200);
  await expect(cards(page)).toHaveText(asOpened);

  // With the first card out of sight and the finger on the second, the browser would keep that card
  // in view and scroll the page after it: the swap would not be seen.
  for (const order of [swapped, asOpened]) {
    await cards(page)
      .last()
      .evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 150));
    const scrolled = await page.evaluate(() => window.scrollY);
    const [was] = await cards(page).last().allTextContents();
    await swipe(page, cards(page).last(), -200);
    await expect(cards(page)).toHaveText(order);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
    // What was under the finger has gone up, and the other is there.
    await expect(heading(was?.slice(0, 1) ?? '')).not.toBeInViewport();
  }

  // A board wider than the screen pans under the finger, and swaps from its edge.
  await page.setViewportSize({ width: 320, height: 800 });
  const board = page.locator('.lb-board-scroll', { has: page.locator('#kb-A') });
  await swipe(page, board, -200);
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expect(cards(page)).toHaveText(asOpened);
  await swipe(page, board, -200);
  await expect(cards(page)).toHaveText(swapped);
});
