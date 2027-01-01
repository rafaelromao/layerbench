import { expect, type Page, test } from '@playwright/test';

/** How far the page is wider than the screen. A phone must never scroll sideways. */
function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/**
 * The Library on a Portuguese text, scored. The layouts whose authors' layers have no accents skip
 * its accented letters, and say so below their numbers.
 */
async function openSkipping(page: Page): Promise<void> {
  await page.goto('/library?corpus=pt-br-general&sample=10000');
  await expect(page.getByText(/^Lower is better for both/)).toBeVisible({ timeout: 120_000 });
}

/**
 * Every card that says what it skips or lacks has each note on a line below its two numbers, the
 * note's text inside it, and on a screen with room for both, the numbers on one row. Each card is
 * measured in one pass, so a card added late cannot move the others between measurements.
 */
async function expectSkipsBelow(page: Page, { oneRow }: { oneRow: boolean }): Promise<void> {
  const cards = await page.locator('article').evaluateAll((articles) =>
    articles.flatMap((card) => {
      const notes = [...card.querySelectorAll('.lb-skips, .lb-lacks')];
      if (notes.length === 0) return [];
      const chips = [...card.querySelectorAll('dl > div')].map((c) => c.getBoundingClientRect());
      const bottom = Math.max(...chips.map((c) => c.bottom));
      return [
        {
          name: card.querySelector('h3')?.textContent ?? '',
          chips: chips.length,
          oneRow: chips.every((c) => Math.abs(c.top - (chips[0]?.top ?? 0)) < 1),
          below: notes.every((n) => n.getBoundingClientRect().top >= bottom),
          inside: notes.every((n) => n.scrollWidth <= n.clientWidth),
        },
      ];
    }),
  );
  expect(cards.length, 'cards that skip something').toBeGreaterThan(0);
  for (const card of cards) {
    expect(card.chips, `${card.name}: Effort and SFB`).toBe(2);
    if (oneRow) expect(card.oneRow, `${card.name}: the numbers share a row`).toBe(true);
    expect(card.below, `${card.name}: the note is below the numbers`).toBe(true);
    expect(card.inside, `${card.name}: the note wraps inside its card`).toBe(true);
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);
}

test('More metrics opens on click or tap before a metric is selected', async ({
  page,
  isMobile,
}) => {
  await page.goto('/library?sample=10000');
  const more = page.getByRole('combobox', { name: 'More metrics' });
  const effort = page.getByRole('radio', { name: 'Effort', exact: true });
  await expect(effort).toBeChecked();

  // selectOption alone bypasses hit testing, so it can pass even when CSS blocks the picker.
  if (isMobile) await more.tap({ timeout: 10_000 });
  else await more.click({ timeout: 10_000 });
  await expect(more.and(page.locator(':open'))).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(effort).toBeChecked();
  await expect(more).toHaveValue('');

  await page.keyboard.press('ArrowDown');
  await expect(more).not.toHaveValue('');
  const chips = page.locator('article').first().locator('dl dt');
  await expect(chips).toHaveCount(3, { timeout: 30_000 });
  await effort.click();
  await expect(chips).toHaveCount(2);
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout only');

  test('wide previews fit every key inside the card without panning', async ({ page }) => {
    await page.goto('/library');
    const card = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: 'Enthium', exact: true }) });
    const board = card.locator('.lb-board-scroll');
    await expect(board.locator('svg')).toBeVisible();
    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 850 });
      const drawing = await board.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const caps = [...el.querySelectorAll('rect.lb-key-cap')];
        return {
          count: caps.length,
          overflow: el.scrollWidth - el.clientWidth,
          inside: caps.every((cap) => {
            const box = cap.getBoundingClientRect();
            return box.left >= bounds.left && box.right <= bounds.right;
          }),
        };
      });
      expect(drawing.count).toBe(42);
      expect(drawing.overflow).toBeLessThanOrEqual(1);
      expect(drawing.inside).toBe(true);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test('the list never scrolls sideways, with a custom layout in it', async ({ page }) => {
    // A custom layout's card has the most on it: its badge and every action. New layout makes one,
    // and opens it in Analyze, to edit.
    await page.goto('/library');
    await page.getByRole('button', { name: 'New layout' }).click();
    await page.getByLabel('New layout name').fill('Qwerty copy');
    await page.getByRole('button', { name: 'Create and edit' }).click();
    await expect(page).toHaveURL(/\/analyze\?/);

    await page.goto('/library');
    await expect(page.getByRole('button', { name: 'Delete Qwerty copy' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("a card's two numbers share a row, and what it skips is on a line below them", async ({
    page,
    viewport,
  }) => {
    test.slow();
    await openSkipping(page);
    // 360px, the narrowest common Android phone, then the project's own phone. Below 360px the two
    // numbers may wrap onto two rows, but must still not scroll.
    for (const width of new Set([360, viewport?.width ?? 360])) {
      await page.setViewportSize({ width, height: viewport?.height ?? 800 });
      await expectSkipsBelow(page, { oneRow: width >= 360 });
    }
  });
});

test.describe('at a desk', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout only');

  test("a card's two numbers share a row, and what it skips is on a line below them", async ({
    page,
  }) => {
    test.slow();
    await openSkipping(page);
    await expectSkipsBelow(page, { oneRow: true });
  });
});

test('heatmaps colour the cards in every measure, and the page never scrolls sideways', async ({
  page,
  isMobile,
}) => {
  test.slow();
  await page.goto('/library?corpus=pt-br-general&sample=10000');
  const toggle = page.getByRole('button', { name: 'Heatmaps' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lb-heat-legend')).toBeVisible();
  await expect(page.getByText(/^Lower is better for both/)).toBeVisible({ timeout: 120_000 });

  const qwerty = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Qwerty', exact: true }) });
  const heated = () =>
    qwerty
      .locator('.lb-key-cap')
      .evaluateAll(
        (caps) =>
          caps.filter((cap) => /--lb-heat\) [1-9]/.test(cap.getAttribute('style') ?? '')).length,
      );
  expect(await heated()).toBeGreaterThan(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Choosing another measure needs no new analysis, and no room the screen does not have. Layer
  // taps may leave a layer plain; every other measure colours something on Qwerty's base layer.
  const widths = isMobile ? [undefined, 320] : [undefined];
  for (const width of widths) {
    if (width) await page.setViewportSize({ width, height: 800 });
    const choice = page.getByRole('combobox', { name: 'Heat' });
    for (const mode of ['sfb', 'effort', 'travel', 'layer_taps', 'usage']) {
      await choice.selectOption(mode);
      if (mode !== 'layer_taps') expect(await heated(), mode).toBeGreaterThan(0);
      expect(await overflow(page), mode).toBeLessThanOrEqual(0);
    }
  }
});

/**
 * What the test does around the chip press. `'banner'` stands in for the shell's global
 * `StillWorking` alert: a plain `role="status"` alert is put above `main` and taken away again, so
 * the page changes height around the held card with no render of the Library to correct it.
 */
type Mode = 'banner';

/** The banner, the one sibling of `main#main` that is a `role="status"` alert of the banner's kind. */
const bannerLocator = (page: Page) => page.locator('#test-external-banner');

/**
 * Two `requestAnimationFrame` callbacks: the first after the change is laid out and the observer
 * that holds the card has scrolled for it, the second with the page at rest, so the next change
 * starts from a page the observer has already corrected.
 */
async function twoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

/** Mounts the banner above the Library, as the shell's `StillWorking` alert does, and waits the
 * observer out. */
async function showBanner(page: Page): Promise<void> {
  await page.evaluate(() => {
    const main = document.querySelector('main#main');
    if (main === null) throw new Error('the page has no main#main');
    const banner = document.createElement('div');
    banner.id = 'test-external-banner';
    banner.className = 'alert alert-warning';
    banner.setAttribute('role', 'status');
    banner.textContent = 'Still working. This can take a while.';
    main.before(banner);
  });
  await expect(bannerLocator(page)).toBeVisible();
  await twoFrames(page);
}

/** Takes the banner away again, and waits the observer out. */
async function hideBanner(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.getElementById('test-external-banner')?.remove();
  });
  await expect(bannerLocator(page)).toHaveCount(0);
  await twoFrames(page);
}

async function expectCardHeld(page: Page, firstVisit: boolean, mode?: Mode): Promise<void> {
  await page.goto('/library?corpus=en-general&sample=10000');
  await expect(page.getByText(/^Lower is better for both/)).toBeVisible({ timeout: 120_000 });

  const names = () =>
    page.locator('.lb-library-card h3').evaluateAll((titles) => titles.map((t) => t.textContent));
  const before = await names();
  // A card below the first with a chip for a text it is not on: most layouts are for English
  // alone, so few have one.
  const name = await page.evaluate(
    () =>
      [...document.querySelectorAll('.lb-library-card')]
        .slice(1)
        .find((card) => card.querySelector('.lb-language-chip[aria-pressed="false"]'))
        ?.querySelector('h3')?.textContent ?? null,
  );
  expect(name, 'a card with a chip for another text').not.toBeNull();
  const held = page
    .locator('.lb-library-card')
    .filter({ has: page.getByRole('heading', { name: name ?? '', exact: true }) });
  // Scrolled to 60% of the way down the screen, but no lower than the top of the first card: the
  // window cannot scroll above the top of the page, so a card ranked first could not be held lower.
  await held.evaluate((card) => {
    const first = document.querySelector('.lb-library-card')?.getBoundingClientRect().top ?? 0;
    const at = Math.min(window.innerHeight * 0.6, first + window.scrollY - 15);
    window.scrollTo(0, window.scrollY + card.getBoundingClientRect().top - at);
  });
  const chip = held.locator('.lb-language-chip[aria-pressed="false"]').first();
  await expect(chip).toBeInViewport();
  const bar = page.getByRole('region', { name: 'Analytics preferences' });
  if (firstVisit) {
    await expect(bar).toBeVisible();
    // Let the browser bring an obscured chip above the fixed bar before measuring the hold.
    await chip.click({ trial: true });
  } else {
    await expect(bar).toHaveCount(0);
  }

  // Where the card is on the screen is read on every frame from here, in the page itself: two reads
  // from outside, apart, would each catch the list at another point of its re-sorting. A frame with
  // the window at the end of its range is left out: a card ranked last or first cannot be held
  // where it was past it, and nothing is wrong when it is not. `travelled` is how far the card
  // went in the page itself, wherever the window was: the distance the hold has to make up for.
  await held.evaluate((card) => {
    const top = card.getBoundingClientRect().top;
    const track = { top, at: top + window.scrollY, worst: 0, travelled: 0, running: true };
    Object.assign(window, { held: track });
    const frame = () => {
      const now = card.getBoundingClientRect().top;
      track.travelled = Math.max(track.travelled, Math.abs(now + window.scrollY - track.at));
      const last = document.documentElement.scrollHeight - window.innerHeight;
      const atEnd = window.scrollY <= 0.5 || window.scrollY >= last - 0.5;
      if (!atEnd) track.worst = Math.max(track.worst, Math.abs(now - track.top));
      if (track.running) requestAnimationFrame(frame);
    };
    frame();
  });

  await chip.click();
  // Scored on the other text, then the last layouts that moved: the list is sorted again at once,
  // as each score lands and when it is done.
  await expect(page.getByText(/^Scoring layouts on a sample/)).toBeVisible();
  if (mode === 'banner') {
    // The banner comes and goes while the scoring is still running, not only once it is done.
    await showBanner(page);
    await hideBanner(page);
  }
  await expect(page.getByText(/^Lower is better for both/)).toBeVisible({ timeout: 120_000 });
  if (mode === 'banner') {
    const canScroll = await page.evaluate(
      () =>
        window.scrollY > 1 &&
        window.scrollY < document.documentElement.scrollHeight - window.innerHeight - 1,
    );
    expect(canScroll, 'the held card is away from the scroll limits').toBe(true);
    await showBanner(page);
    await hideBanner(page);
  }
  await page.waitForTimeout(500);

  const { worst, travelled } = await held.evaluate(() => {
    const track = (
      window as unknown as { held: { worst: number; travelled: number; running: boolean } }
    ).held;
    track.running = false;
    return { worst: track.worst, travelled: track.travelled };
  });
  // The list really was ranked again, and this card really went somewhere in it: a card that
  // stayed in its row would stay put with no hold at all.
  expect(await names()).not.toEqual(before);
  expect(travelled, 'how far the card went in the list').toBeGreaterThan(100);
  expect(worst).toBeLessThanOrEqual(1);
  if (firstVisit) await expect(bar).toBeVisible();
}

test('a card stays where it is on the screen while its language chip ranks the list again', async ({
  page,
}) => {
  test.slow();
  await expectCardHeld(page, false);
});

test('an external status banner above the Library appears and disappears while a card is held', async ({
  page,
}) => {
  test.slow();
  await expectCardHeld(page, false, 'banner');
});

test.describe('first visit with analytics consent', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a card stays where it is while its language chip ranks the list again', async ({
    page,
  }) => {
    test.skip(process.env.E2E_PREVIEW === '1', 'Consent is inactive in production preview');
    test.slow();
    await expectCardHeld(page, true);
  });
});
