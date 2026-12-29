import { expect, type Locator, type Page, test } from '@playwright/test';

const EDIT = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=20000';

/** Phones upright, from the narrowest, phones on their side, and a tablet. */
const TOUCH_WIDTHS = [320, 360, 384, 412, 640, 667, 740, 768];

/**
 * How tall the bar over Analyze is and where in it each button is, by name. Cancel is left out, as
 * it comes with an edit.
 */
function placesInBar(bar: Locator): Promise<{ height: number; at: Record<string, number[]> }> {
  return bar.evaluate((el) => {
    const corner = el.getBoundingClientRect();
    const buttons = [...el.querySelectorAll('button')].filter((b) => !b.closest('dialog'));
    const at = buttons.map((b): [string, number[]] => {
      const r = b.getBoundingClientRect();
      return [
        b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '',
        [Math.round(r.x - corner.x), Math.round(r.y - corner.y)],
      ];
    });
    return {
      height: Math.round(corner.height),
      at: Object.fromEntries(at.filter(([name]) => name !== 'Cancel')),
    };
  });
}

/** The bar's buttons and its picker, by name, in the order they are read and tabbed. */
function orderInBar(bar: Locator): Promise<string[]> {
  return bar.evaluate((el) =>
    [...el.querySelectorAll('button, select')]
      .filter((c) => !c.closest('dialog'))
      .map((c) => c.getAttribute('aria-label') ?? c.textContent?.trim() ?? ''),
  );
}

async function openEdit(page: Page): Promise<void> {
  await page.goto(EDIT);
  await expect(page.getByRole('list', { name: 'Summary metrics' })).toBeVisible({
    timeout: 45_000,
  });
}

/** How far the page is wider than the screen. A phone must never scroll sideways. */
function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/**
 * The board's area all on screen, under the page's sticky header and over the bottom edge of the
 * screen: the keys, the layer navigator, the tray and the hint that says what is armed, though not
 * the legend or the summary under them, which are in the same card. The page scrolls smoothly, so
 * this waits for it to get there, and a failure says by how much the area is cut at each edge.
 */
async function expectBoardWhole(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const box = await page.locator('.lb-board-area').boundingBox();
        const header = await page.locator('header.sticky').first().boundingBox();
        const screen = page.viewportSize()?.height ?? 0;
        if (!box || !header) return 'not drawn';
        const top = box.y - (header.y + header.height);
        const bottom = screen - (box.y + box.height);
        // A pixel of rounding is not a cut.
        return top >= -1 && bottom >= -1
          ? 'whole'
          : `${Math.round(top)}px clear of the header, ${Math.round(bottom)}px clear of the bottom`;
      },
      { message: 'the board area, all in view', timeout: 5_000 },
    )
    .toBe('whole');
}

/**
 * Visible controls inside `selector` that are smaller than the 24px WCAG 2.5.8 asks for, named so
 * a failure says which.
 */
function smallTargets(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return [`nothing matches ${sel}`];
    const small: string[] = [];
    const controls = root.querySelectorAll(
      'button, input, select, summary, a[href], [role="button"], [role="tab"]',
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (box.width < 24 || box.height < 24) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? '';
        small.push(
          `${el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}×${Math.round(box.height)}`,
        );
      }
    }
    return small;
  }, selector);
}

test('every panel but the Board is a carousel as tall as the Combos one, its slides whole', async ({
  page,
}) => {
  await openEdit(page);
  const heights: Record<string, number> = {};
  for (const tab of [
    'Combos',
    'Layers',
    'Special Behaviors',
    'Typing paths',
    'Configuration',
    'Export',
  ]) {
    await page.getByRole('tab', { name: tab }).click();
    const strip = page.locator('.lb-carousel');
    await expect(strip).toHaveCount(1);
    heights[tab] = (await strip.boundingBox())?.height ?? 0;
    // Wider than its panel or not, it scrolls inside itself, and the page never does.
    expect.soft(await overflow(page), tab).toBeLessThanOrEqual(0);
    // Every slide holds what is in it: one that needs a scroll bar of its own has outgrown the strip.
    const cut = await strip.evaluate((el) =>
      [...el.children]
        .filter((slide) => slide.scrollHeight > slide.clientHeight + 1)
        .map((slide) => slide.textContent?.trim().slice(0, 30)),
    );
    // Soft: a failing tab says so and the rest are still looked at, so one run names every tab.
    expect.soft(cut, tab).toEqual([]);
    // A combo's keys are clear of its Remove button, a tap on one never reaching the other.
    const under = await strip.evaluate((el) =>
      [...el.querySelectorAll('.lb-combo-slide')].flatMap((slide) => {
        const x = slide.querySelector('.lb-slide-remove')?.getBoundingClientRect();
        const k = slide.querySelector('.lb-combo-slide-keys')?.getBoundingClientRect();
        if (!x || !k) return [];
        const across = Math.min(x.right, k.right) - Math.max(x.left, k.left);
        const down = Math.min(x.bottom, k.bottom) - Math.max(x.top, k.top);
        return across > 0 && down > 0
          ? [k.width ? (slide.textContent ?? '').slice(0, 20) : '']
          : [];
      }),
    );
    expect.soft(under, tab).toEqual([]);
  }
  // On a phone the strips of Combos and Special Behaviors, which draw the board under them, are
  // shorter, and as tall as each other; the rest are as tall as each other.
  const phone = (page.viewportSize()?.width ?? 0) < 640;
  const short = phone ? ['Combos', 'Special Behaviors'] : [];
  const tall = Object.keys(heights).filter((tab) => !short.includes(tab));
  for (const [tab, height] of Object.entries(heights)) {
    expect(height, tab).toBeGreaterThan(0);
    const like = short.includes(tab) ? heights.Combos : heights[tall[0]];
    expect(Math.abs(height - like), tab).toBeLessThanOrEqual(1);
  }
  if (phone) expect(heights.Combos).toBeLessThan(heights[tall[0]]);
});

test('the Board tab holds the Key hint and A word, typed over the board at every width, with the Legend’s button in the board’s card', async ({
  page,
  isMobile,
}) => {
  await openEdit(page);
  const hint = page.getByRole('region', { name: 'Key', exact: true });
  const word = page.getByRole('region', { name: 'A word, typed', exact: true });
  const card = page.getByRole('region', { name: 'Board', exact: true });
  await expect(hint).toBeVisible();
  await expect(word).toBeVisible();

  const [h, w, area] = await Promise.all(
    [hint, word, page.locator('.lb-board-area')].map((it) => it.boundingBox()),
  );
  if (!h || !w || !area) throw new Error('the hint, the word or the board is not drawn');
  // Both are above the board, side by side and as tall as each other.
  expect(h.y + h.height).toBeLessThanOrEqual(area.y);
  expect(w.y + w.height).toBeLessThanOrEqual(area.y);
  expect(Math.abs(h.y - w.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(h.height - w.height)).toBeLessThanOrEqual(1);
  expect(h.x + h.width).toBeLessThanOrEqual(w.x);
  // At a desk the hint, which has the text, has the more of the row, so that the row is short.
  if (!isMobile) {
    expect(h.width).toBeGreaterThan(w.width * 1.8);
    expect(h.height).toBeLessThanOrEqual(120);
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // The summary is in the board's card on a phone, and below it at a desk. The legend is a button
  // in the row of the heat choice, not a section that takes a row of the card, folded or not: it
  // opens a popup.
  await expect(page.getByRole('region', { name: 'Summary', exact: true })).toBeVisible();
  await expect(card.getByRole('region', { name: 'Summary', exact: true })).toHaveCount(
    isMobile ? 1 : 0,
  );
  await expect(card.getByRole('region', { name: 'Legend', exact: true })).toHaveCount(0);
  const legend = card.getByRole('button', { name: 'Legend', exact: true });
  const heading = card.getByRole('button', { name: 'Board', exact: true });
  // In the row of the Board heading, at every width, where there is room: it adds no row, and the
  // Heat choice's row has nothing more in it.
  const [hb, lb] = await Promise.all([heading, legend].map((it) => it.boundingBox()));
  expect(hb && lb).toBeTruthy();
  if (hb && lb) {
    expect(Math.abs(lb.y + lb.height / 2 - (hb.y + hb.height / 2))).toBeLessThan(hb.height);
    // At the right of the heading, not beside it.
    expect(lb.x).toBeGreaterThan(hb.x + hb.width);
  }
  await legend.click();
  const popup = page.getByRole('dialog', { name: 'Legend' });
  await expect(popup).toBeVisible();
  // The popup is inside the screen, and the page behind it does not scroll sideways, opened as it
  // is.
  const box = await popup.locator('.modal-box').boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.x >= 0 && box.x + box.width <= viewport.width + 1).toBe(true);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await popup.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(popup).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('a long macro key has a readable metrics heading without horizontal overflow', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 800 });
  await openEdit(page);
  await page.getByRole('button', { name: /^Key LHI:/ }).click();
  const binding = page.getByRole('textbox', { name: 'Binding for LHI' });
  await binding.fill('&macro The quick brown fox jumps over the lazy dog.');
  await binding.press('Enter');
  const summary = page.getByRole('region', { name: 'Summary' });
  const numbers = isMobile
    ? page.getByRole('dialog', { name: /^Key metrics/ })
    : page.getByRole('region', { name: 'Key Numbers' });
  if (isMobile) await summary.getByRole('button', { name: 'Key metrics' }).click();
  const heading = numbers.getByRole('heading', { name: /The␣quick␣brown.*… \(LHI\) on Alpha 1/ });
  await expect(heading).toBeVisible();
  const fits = await heading.evaluate((el) => {
    const bounds = el.getBoundingClientRect();
    const parent = el.parentElement!.getBoundingClientRect();
    return bounds.width <= parent.width + 1 && el.scrollWidth <= el.clientWidth + 1;
  });
  expect(fits).toBe(true);
  if (isMobile) {
    const box = numbers.locator('.modal-box');
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("a metric's ? costs its card nothing, and explains it from the keyboard", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone has no cards on the page');
  await openEdit(page);
  const cards = page.locator('section[id^="metric-"]');
  await expect(cards.first()).toBeVisible();
  const screen = page.viewportSize() ?? { width: 1280, height: 800 };
  // On every card, down to the narrowest desk, where names wrap: a target of its size, clear of the
  // number and of the card's other controls, on a card that is as tall without it.
  for (const width of [1024, 1152, screen.width]) {
    await page.setViewportSize({ ...screen, width });
    const costs = await cards.evaluateAll((all) =>
      all.flatMap((card) => {
        const help = card.querySelector<HTMLElement>('.lb-explain');
        const header = card.querySelector('header');
        if (!help || !header) return [`${card.id}: no ?`];
        const over = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
          Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
        const target = help.getBoundingClientRect();
        const circle = help.firstElementChild?.getBoundingClientRect() ?? target;
        const others = [...card.querySelectorAll('button, a, summary')].filter((el) => el !== help);
        const said = [
          Math.min(target.width, target.height) < 24 && 'under 24px',
          over(circle, header.children[1].getBoundingClientRect()) && 'over the number',
          others.some((el) => over(target, el.getBoundingClientRect())) && 'over a control',
        ];
        const tall = card.getBoundingClientRect().height;
        help.style.display = 'none';
        if (card.getBoundingClientRect().height < tall) said.push('taller for it');
        help.style.display = '';
        return said.filter(Boolean).map((what) => `${card.id}: ${what}`);
      }),
    );
    expect(costs, `${width}px`).toEqual([]);
  }

  await page.setViewportSize({ ...screen, width: 1024 });
  const help = page.getByRole('button', { name: 'About Redirects', exact: true });
  const popup = page.getByRole('dialog', { name: 'About Redirects' });
  const closings: [string, () => Promise<void>][] = [
    ['Escape', () => page.keyboard.press('Escape')],
    ['its button', () => popup.getByRole('button', { name: 'Close', exact: true }).click()],
    ['a click beside it', () => page.mouse.click(4, 4)],
  ];
  for (const [how, close] of closings) {
    await help.focus();
    await page.keyboard.press('Enter');
    await expect(popup, how).toBeVisible();
    await expect(page.getByRole('dialog'), 'the card is not enlarged').toHaveCount(1);
    const box = await popup.locator('.modal-box').boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 1024).toBe(true);
    expect(
      await popup.locator('.modal-box').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBe(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await close();
    await expect(popup, how).toHaveCount(0);
    await expect(help, how).toBeFocused();
  }
});

test("the bar's buttons look alike, none narrower than it is tall", async ({ page, isMobile }) => {
  await openEdit(page);
  const bar = page.getByRole('region', { name: 'Layout' });
  const looks = () =>
    bar.evaluate((el) =>
      [...el.querySelectorAll('button')]
        .filter((b) => !b.closest('dialog'))
        .map((b) => {
          const { width, height } = b.getBoundingClientRect();
          const css = getComputedStyle(b);
          return {
            name: b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '',
            icon: b.querySelector('svg')?.checkVisibility() ?? false,
            width,
            height,
            look: [css.backgroundColor, css.borderColor, css.borderWidth, css.color].join(' '),
          };
        }),
    );
  const check = async (state: string, filled: string[]) => {
    // The pointer is off the bar, and the fade of a button's colours is over.
    await page.mouse.move(0, 0);
    await expect
      .poll(async () => {
        const all = await looks();
        const plain = all.filter((b) => !filled.includes(b.name));
        return new Set(plain.map((b) => b.look)).size;
      }, state)
      .toBe(1);
    const all = await looks();
    for (const b of all) {
      const it = `${state}: ${b.name}`;
      expect.soft(Math.abs(b.height - all[0].height), it).toBeLessThanOrEqual(0.5);
      expect.soft(b.width, it).toBeGreaterThanOrEqual(b.height - 0.5);
      if (b.icon) expect.soft(Math.abs(b.width - b.height), it).toBeLessThanOrEqual(0.5);
      // Sized for a finger where there is one.
      if (isMobile) expect.soft(Math.min(b.width, b.height), it).toBeGreaterThanOrEqual(40);
    }
    return all;
  };
  const icons = (all: { name: string; icon: boolean }[]) =>
    all.filter((b) => b.icon).map((b) => b.name);

  const own = await check('as it comes', []);
  expect(icons(own)).toEqual(isMobile ? ['Settings', 'New variant', 'Compare', 'Share'] : []);
  // In the order they are read and tabbed: Settings with the ways to keep the layout, New variant
  // beside the picker, which lists what it makes.
  expect(await orderInBar(bar)).toEqual([
    'Save',
    'Save as copy',
    'Settings',
    'Layout',
    'New variant',
    'Compare',
    'Share',
  ]);

  // Save alone stands out, while there is an edit to keep.
  await page.getByRole('button', { name: /^Key LHI:/ }).press('Delete');
  await expect(bar.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await check('edited', ['Save']);
  await bar.getByRole('button', { name: 'Cancel' }).click();

  await bar.getByRole('button', { name: 'New variant' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Create variant' }).click();
  await expect(bar.getByRole('button', { name: 'Promote' })).toBeVisible({ timeout: 20_000 });
  await check('a variant', []);
  expect(await orderInBar(bar)).toEqual([
    'Save',
    'Promote',
    'Delete variant',
    'Settings',
    'Layout',
    'New variant',
    'Compare',
    'Share',
  ]);
});

test("no width draws the bar's controls over each other, however long a name in it", async ({
  page,
}) => {
  test.slow();
  // A text of the user's own, whose name is one long word: Settings' summary leads with it.
  await page.goto('/corpus');
  await page.getByLabel('Corpus name').fill('my_team_chat_export_2026');
  await page
    .getByLabel('Corpus text')
    .fill('the quick brown fox jumps over the lazy dog. '.repeat(400));
  await page.getByRole('button', { name: 'Build corpus' }).click();
  await page.getByRole('link', { name: 'Analyze with it' }).click();
  await expect(page.getByRole('list', { name: 'Summary metrics' })).toBeVisible({
    timeout: 45_000,
  });
  const bar = page.getByRole('region', { name: 'Layout', exact: true });
  await bar.getByRole('button', { name: 'New variant' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('Magic Romak with a rather long name of its own');
  await dialog.getByRole('button', { name: 'Create variant' }).click();
  await expect(bar.getByRole('button', { name: 'Promote' })).toBeVisible({ timeout: 20_000 });
  for (const width of [320, 360, 412, 640, 667, 700, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const wrong = await bar.evaluate((el) => {
      const edge = el.getBoundingClientRect();
      const all = [...el.querySelectorAll('button, select, input')]
        .filter((c) => !c.closest('dialog'))
        .map((c) => ({
          name: c.getAttribute('aria-label') ?? c.textContent?.trim() ?? '',
          box: c.getBoundingClientRect(),
        }));
      return all.flatMap((a, i) => [
        ...(a.box.left < edge.left || a.box.right > edge.right ? [`${a.name} out of the bar`] : []),
        ...all
          .slice(i + 1)
          .filter(
            (b) =>
              Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 &&
              Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5,
          )
          .map((b) => `${a.name} over ${b.name}`),
      ]);
    });
    expect.soft(wrong, `${width}px`).toEqual([]);
    expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);

    // Settings ends the row of the ways to keep the layout, over the picker's; New variant is the
    // first button of the picker's, which still has room for a name.
    const box = async (control: Locator) => {
      const b = await control.boundingBox();
      if (!b) throw new Error('not drawn');
      return { ...b, right: b.x + b.width, bottom: b.y + b.height };
    };
    const [save, remove, settings, picker, variant, compare] = await Promise.all([
      box(bar.getByRole('button', { name: 'Save', exact: true })),
      box(bar.getByRole('button', { name: 'Delete variant' })),
      box(bar.getByRole('button', { name: 'Settings' })),
      box(bar.getByRole('combobox', { name: 'Layout' })),
      box(bar.getByRole('button', { name: 'New variant' })),
      box(bar.getByRole('button', { name: 'Compare' })),
    ]);
    expect.soft(Math.abs(settings.y - save.y), `${width}px`).toBeLessThanOrEqual(1);
    expect.soft(settings.x, `${width}px`).toBeGreaterThanOrEqual(remove.right);
    expect.soft(settings.bottom, `${width}px`).toBeLessThanOrEqual(picker.y);
    // A line of two rows is a little taller than the buttons, which are centred on it.
    expect.soft(Math.abs(variant.bottom - picker.bottom), `${width}px`).toBeLessThanOrEqual(4);
    expect.soft(variant.x, `${width}px`).toBeGreaterThanOrEqual(picker.right);
    expect.soft(variant.right, `${width}px`).toBeLessThanOrEqual(compare.x);
    expect.soft(picker.width, `${width}px`).toBeGreaterThanOrEqual(144);

    // What the numbers are made with is said between them at a desk, and left out on a phone. The
    // dialog behind Settings has the text's name too, in its list of texts.
    const said = bar.getByText(/^my_team_chat_export_2026 · /);
    await expect.soft(said, `${width}px`).toHaveCount(1);
    await expect.soft(said, `${width}px`).toBeVisible({ visible: width >= 640 });
    if (width >= 640) {
      const line = await box(said);
      // Its long word breaks to fit, rather than be cut off at the side.
      const cut = await said.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect.soft(cut, `${width}px`).toBeLessThanOrEqual(0);
      expect.soft(line.x, `${width}px`).toBeGreaterThanOrEqual(variant.right);
      expect.soft(line.right, `${width}px`).toBeLessThanOrEqual(compare.x);
    }
  }
});

test('Undo and Redo share the language row on a phone, to the right and above the metrics', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'at a desk they are beside the board');
  await openEdit(page);
  const summary = page.getByRole('region', { name: 'Summary' });
  const languages = summary.getByRole('group', { name: 'Languages it is for' });
  const undo = summary.getByRole('button', { name: 'Undo' });
  const redo = summary.getByRole('button', { name: 'Redo' });
  const metrics = summary.getByRole('list', { name: 'Summary metrics' });
  const [l, u, r, m] = await Promise.all(
    [languages, undo, redo, metrics].map((it) => it.boundingBox()),
  );
  if (!l || !u || !r || !m) throw new Error('Summary controls or metrics not drawn');
  expect(Math.abs(l.y + l.height / 2 - u.y - u.height / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(u.y - r.y)).toBeLessThanOrEqual(1);
  expect(u.x).toBeGreaterThanOrEqual(l.x + l.width - 1);
  expect(r.x + r.width).toBeGreaterThanOrEqual(m.x + m.width - 1);
  expect(m.y).toBeGreaterThanOrEqual(Math.max(u.y + u.height, r.y + r.height));
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout only');

  test('nothing scrolls sideways, and every control is a target a finger can hit', async ({
    page,
  }) => {
    await openEdit(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    const inspector = page.getByRole('group', { name: 'Edit LHI' });
    await expect(inspector).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await smallTargets(page, '.lb-inspector')).toEqual([]);
    // The kind tiles are what a finger reaches for first, so they get the full 44px.
    for (const tile of await inspector.locator('.lb-kind-tile').all()) {
      expect((await tile.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test('the keys are drawn big enough to tap, and the whole board fits the screen', async ({
    page,
  }) => {
    await openEdit(page);
    const caps = page.locator('#kb-analyze g[data-key] rect.lb-key-cap');
    const sizes = await caps.evaluateAll((rects) =>
      rects.map((r) => Math.min(r.getBoundingClientRect().width, r.getBoundingClientRect().height)),
    );
    expect(sizes.length).toBeGreaterThan(0);
    // At least what a phone's own keyboard gives a key on the narrowest screen, 320px.
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(28);
    // A 24-key split board fits a phone with its halves drawn close: nothing to pan.
    const pans = await page
      .locator('.lb-board-scroll')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(pans).toBeLessThanOrEqual(1);
  });

  test('the editor opens in view between the board and the Summary, and the board scrolls away with the page', async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    const inspector = page.getByRole('group', { name: 'Edit LHI' });
    await expect(inspector).toBeInViewport();
    // As drawn, not as written: a style can put a part of the card after the next. The boxes are
    // read in one frame: the page is still scrolling to the editor, smoothly, and two reads apart
    // would each catch it at another point.
    const gaps = await inspector.evaluate((el) => {
      const box = (selector: string) =>
        (document.querySelector(selector) as Element).getBoundingClientRect();
      const editor = el.getBoundingClientRect();
      return {
        underBoard: editor.top - box('.lb-board-area').bottom,
        overSummary: box('.lb-edit-summary').top - editor.bottom,
      };
    });
    expect(gaps.underBoard).toBeGreaterThanOrEqual(0);
    expect(gaps.overSummary).toBeGreaterThanOrEqual(0);

    // The page stops with the editor's top, which names the key and closes it, clear of the header.
    const close = inspector.getByRole('button', { name: 'Close the key editor' });
    await expect
      .poll(async () => {
        const header = await page.locator('header.sticky').first().boundingBox();
        const top = await close.boundingBox();
        return header && top ? top.y - (header.y + header.height) : Number.NaN;
      })
      .toBeGreaterThanOrEqual(0);
    await expect(close).toBeInViewport({ ratio: 1 });

    // The board is not pinned, which on a phone would take most of the screen: scrolled far enough
    // down, it is gone, and the inspector has the room.
    await page.evaluate(() => window.scrollBy(0, 2000));
    await page.waitForTimeout(200);
    const board = await page.locator('.lb-board-area').boundingBox();
    expect((board?.y ?? 0) + (board?.height ?? 0)).toBeLessThanOrEqual(0);
  });

  test("the key's metrics are a popup that fits the smallest screen, and closes back to its button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    const inspector = page.getByRole('group', { name: 'Edit LHI' });
    const summary = page.getByRole('region', { name: 'Summary', exact: true });
    const button = summary.getByRole('button', { name: 'Key metrics' });
    const popup = page.getByRole('dialog', { name: /^Key metrics/ });
    await expect(page.getByRole('region', { name: 'Key Numbers' })).toHaveCount(0);
    // At the right end of the Summary's heading row, which it makes no taller.
    const places = () =>
      summary.evaluate((el) => {
        const toggle = el.querySelector('.lb-collapse-toggle') as Element;
        const row = toggle.closest('div') as Element;
        const metrics = [...el.querySelectorAll('button')].find(
          (b) => b.textContent === 'Key metrics',
        );
        return {
          row: row.getBoundingClientRect().height,
          fromRight: metrics
            ? row.getBoundingClientRect().right - metrics.getBoundingClientRect().right
            : null,
          inRow: metrics ? row.contains(metrics) : null,
        };
      });
    const placed = await places();
    expect(placed.inRow).toBe(true);
    expect(Math.abs(placed.fromRight ?? 99)).toBeLessThanOrEqual(1);
    expect(await smallTargets(page, '.lb-edit-summary')).toEqual([]);
    await inspector.getByRole('button', { name: 'Close the key editor' }).tap();
    await expect(button).toHaveCount(0);
    expect(Math.abs((await places()).row - placed.row)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();

    await button.tap();
    await expect(popup).toBeVisible();
    // Its numbers open their lists once the worker has made them: each is then a target too.
    const parts = popup.getByRole('list', { name: /^Parts of LHI on / });
    await expect(parts.getByRole('button').first()).toBeVisible();
    await parts.getByRole('button').first().tap();
    const box = await popup.locator('.modal-box').boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(568);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await smallTargets(page, 'dialog[open] .modal-box')).toEqual([]);
    // Close stays in sight, however long the list: the numbers scroll, not the popup.
    const close = popup.getByRole('button', { name: 'Close', exact: true });
    await popup.getByRole('button', { name: /^Every number/ }).tap();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.tap();

    // Each way out leaves the key selected and focus on the button.
    for (const leave of [
      () => close.tap(),
      () => page.keyboard.press('Escape'),
      () => page.touchscreen.tap(160, 8),
    ]) {
      await expect(popup).toHaveCount(0);
      await expect(button).toBeFocused();
      await expect(inspector).toBeVisible();
      await button.tap();
      await expect(popup).toBeVisible();
      await leave();
    }
    await expect(popup).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(inspector).toBeVisible();
  });

  test('a number of the Summary opens its details in a popup that fits the smallest screen, the arrows of its navigator staying put', async ({
    page,
  }) => {
    await openEdit(page);
    await expect(page.locator('section[id^="metric-"]')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 568 });
    const summary = page.getByRole('list', { name: 'Summary metrics' });
    const item = summary.getByRole('button', { name: /^SFB/ });
    await item.tap();
    const popup = page.getByRole('dialog');
    const box = popup.locator('.modal-box');
    const next = popup.getByRole('button', { name: 'Next metric' });
    const close = popup.getByRole('button', { name: 'Close', exact: true });
    const at = await next.boundingBox();
    const names = new Set<string>();
    for (const n of [1, 2, 3, 4, 5]) {
      const nav = popup.getByRole('group', { name: 'Metrics' });
      await expect(nav).toContainText(`${n} / 5`);
      names.add(await popup.getByRole('heading').first().innerText());
      await expect(next).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      expect(await next.boundingBox()).toEqual(at);
      expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      if (n < 5) await next.tap();
    }
    expect(names.size).toBe(5);

    // Its ? explains the metric over it, and closing that leaves it open.
    await popup.getByRole('button', { name: /^About / }).tap();
    const about = page.getByRole('dialog', { name: /^About / });
    await expect(about).toBeVisible();
    await about.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(about).toHaveCount(0);
    await expect(next).toBeVisible();

    await close.tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(item).toBeFocused();
  });

  test("a pair tapped in a number's details is outlined on the board, all in view", async ({
    page,
  }) => {
    await openEdit(page);
    await page
      .getByRole('list', { name: 'Summary metrics' })
      .getByRole('button', { name: /^SFB/ })
      .tap();
    await page.getByRole('dialog').locator('.lb-items button').first().tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectBoardWhole(page);
  });

  test("the Summary's heading stays on one row with the key's metrics beside a swap's estimate", async ({
    page,
  }) => {
    // Five analyses of the largest sample, whose estimate stays long enough to be measured.
    test.slow();
    await page.goto('/analyze?layout=qwerty&corpus=en-general&sample=1000000');
    const summary = page.getByRole('region', { name: 'Summary', exact: true });
    await expect(summary.getByRole('list', { name: 'Summary metrics' })).toBeVisible({
      timeout: 45_000,
    });
    const tapKey = (id: string) =>
      page.getByRole('button', { name: new RegExp(`^Key ${id}:`) }).tap();
    /** The heading row at a width, and whether it has both the estimate and the button. */
    const row = () =>
      summary.evaluate((el) => {
        const heading = (el.querySelector('.lb-collapse-toggle') as Element).closest(
          'div',
        ) as Element;
        return {
          height: Math.round(heading.getBoundingClientRect().height),
          text: heading.textContent ?? '',
        };
      });
    const alone = (await row()).height;
    // A pair of its own at each width: a swap taken back has its numbers already, and no estimate.
    for (const [width, from, to] of [
      [320, 'LHI', 'LHM'],
      [360, 'LTI', 'LTM'],
      [375, 'RHI', 'RHM'],
      [412, 'RTI', 'RTM'],
    ] as const) {
      await page.setViewportSize({ width, height: 740 });
      await tapKey(from);
      await page.getByRole('button', { name: 'Swap with…' }).tap();
      await tapKey(to);
      await tapKey('LHR');
      await expect(summary.getByRole('button', { name: 'Key metrics' })).toBeVisible();
      const now = await row();
      // Read out whole, whatever of it a narrow screen has room to show.
      expect(now.text, `${width}px`).toContain('estimate after swap');
      expect.soft(now.height, `${width}px`).toBeLessThanOrEqual(alone + 1);
      expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'Close the key editor' }).tap();
      // The next swap is estimated from this one's analysis, so it waits for it.
      await expect
        .poll(async () => (await row()).text, { timeout: 45_000 })
        .not.toMatch(/estimate|updating/);
    }
  });

  test("an n-gram tapped in the key's metrics is outlined on the board, all in view", async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    await page.getByRole('button', { name: 'Key metrics' }).tap();
    const popup = page.getByRole('dialog', { name: /^Key metrics/ });
    await popup
      .getByRole('list', { name: /^Parts of LHI on / })
      .getByRole('button')
      .first()
      .tap();
    await popup
      .getByRole('list', { name: / through LHI on / })
      .locator('button:not([aria-haspopup])')
      .first()
      .tap();
    await expect(popup).toHaveCount(0);
    await expect(page.locator('#kb-analyze .lb-key-highlight').first()).toBeVisible();
    await expectBoardWhole(page);
  });

  test("the key's metrics show the button for the rest of them, unscrolled, on a common phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    await page.getByRole('button', { name: 'Key metrics' }).tap();
    const popup = page.getByRole('dialog', { name: /^Key metrics/ });
    await expect(popup.getByRole('button', { name: /^Every number/ })).toBeInViewport({ ratio: 1 });
  });

  test("the key's metrics never scroll sideways, at any width of a touch screen", async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    await page.getByRole('button', { name: 'Key metrics' }).tap();
    const popup = page.getByRole('dialog', { name: /^Key metrics/ });
    await popup.getByRole('button', { name: /^Every number/ }).tap();
    for (const width of TOUCH_WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const wide = await popup
        .locator('.modal-box')
        .evaluate((box) =>
          Math.max(...[box, ...box.children].map((el) => el.scrollWidth - el.clientWidth)),
        );
      expect.soft(wide, `${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('a move puts the selection away and brings the board back, focused on the key it landed on', async ({
    page,
  }) => {
    await openEdit(page);
    const editing = page.getByRole('group', { name: /^Edit / });

    // Swap with…, its partner tapped on the board.
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    await page
      .getByRole('group', { name: 'Edit LHI' })
      .getByRole('button', { name: 'Swap with…' })
      .tap();
    const partner = page.getByRole('button', { name: /^Key LHM:/ });
    await partner.tap();
    // Nothing selected, so the page stays on the board. (A tap focuses the key by itself; the list
    // below is where focus has to be handed back.)
    await expect(editing).toHaveCount(0);
    await expect(partner).toBeFocused();
    await expect(partner).toBeInViewport();

    // Send to layer…, picked from the editor's list with the board scrolled away.
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    const editor = page.getByRole('group', { name: 'Edit LHI' });
    // The editor is brought into view first. Should its smooth scroll still be running, the instant
    // scroll away below cancels it.
    await expect(editor).toBeInViewport();
    const send = editor.getByRole('combobox', { name: 'Send LHI to another layer' });
    await page.evaluate(() => window.scrollBy(0, 2000));
    await expect(page.locator('.lb-board-area')).not.toBeInViewport();
    await send.selectOption({ index: 1 });
    await expect(editing).toHaveCount(0);
    const sent = page.getByRole('button', { name: /^Key LHI:/ });
    await expect(sent).toBeFocused();
    await expect(sent).toBeInViewport();
  });

  test('Swap with… and Copy to… bring the whole board into view, for the tap on the other key', async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).tap();
    const editor = page.getByRole('group', { name: 'Edit LHI' });
    // The editor opens under the board and is what the page is brought to: the board's top is cut.
    await expect(editor).toBeInViewport();

    for (const name of ['Swap with…', 'Copy to…']) {
      // Scrolled away, as it is after reading the editor or the numbers under it.
      await page.evaluate(() => window.scrollBy(0, 2000));
      await expect(page.locator('.lb-board-area')).not.toBeInViewport();
      await editor.getByRole('button', { name }).tap();
      await expectBoardWhole(page);
    }

    // The tap that follows lands the copy on the key tapped, which stays in view.
    const partner = page.getByRole('button', { name: /^Key LHM:/ });
    await partner.tap();
    await expect(partner).toBeInViewport();
  });

  test('Undo and Redo open no editor, and stay under the finger that taps them', async ({
    page,
  }) => {
    await openEdit(page);
    const editing = page.getByRole('group', { name: /^Edit / });
    // Two moves, so that Undo can be tapped twice in the same place.
    for (const [from, to] of [
      ['LHI', 'LHM'],
      ['LTI', 'LTM'],
    ]) {
      await page.getByRole('button', { name: new RegExp(`^Key ${from}:`) }).tap();
      await page
        .getByRole('group', { name: `Edit ${from}` })
        .getByRole('button', { name: 'Swap with…' })
        .tap();
      await page.getByRole('button', { name: new RegExp(`^Key ${to}:`) }).tap();
      await expect(editing).toHaveCount(0);
    }

    // The place is measured once, and tapped there again: what is under the finger is the button.
    // By the whole name: a word the metrics list can hold it, as "mundo." does "Undo".
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    const redo = page.getByRole('button', { name: 'Redo', exact: true });
    await undo.scrollIntoViewIfNeeded();
    for (const button of [undo, redo]) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      const scrolled = await page.evaluate(() => window.scrollY);
      for (const left of [1, 0]) {
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        if (left) await expect(button).toBeEnabled();
        else await expect(button).toBeDisabled();
        await expect(editing).toHaveCount(0);
        const now = await button.boundingBox();
        expect(Math.abs((now?.y ?? 0) - box.y)).toBeLessThanOrEqual(1);
        expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
      }
    }
  });

  test("the editor's layers fit the screen, each card's fields clear of its buttons", async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('tab', { name: 'Layers' }).tap();
    const colour = page.getByRole('radiogroup', { name: 'Colour of layer Numbers' });
    await colour.scrollIntoViewIfNeeded();
    // The cards scroll sideways inside their panel, and the page itself never does.
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // The name and the colour end above the card's row of buttons.
    const left = await page.getByRole('button', { name: 'Move Numbers left' }).boundingBox();
    expect(left).not.toBeNull();
    for (const field of [colour, page.getByRole('textbox', { name: 'Name of layer Numbers' })]) {
      const box = await field.boundingBox();
      expect(box).not.toBeNull();
      if (box && left) expect(box.y + box.height).toBeLessThanOrEqual(left.y);
    }
    // Each colour is a circle of at least 24px (WCAG 2.5.8) in a cell of 30px, as a small button is.
    const circles = await colour.getByRole('radio').all();
    expect(circles).toHaveLength(8);
    for (const circle of circles) {
      const dot = await circle.boundingBox();
      const cell = await circle.locator('xpath=..').boundingBox();
      expect(Math.min(dot?.width ?? 0, dot?.height ?? 0)).toBeGreaterThanOrEqual(24);
      expect(Math.min(cell?.width ?? 0, cell?.height ?? 0)).toBeGreaterThanOrEqual(30);
    }
    await colour.getByRole('radio', { name: 'Red' }).tap();
    await expect(colour.getByRole('radio', { name: 'Red' })).toBeChecked();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('the layout picker keeps room to show a name without sideways scroll', async ({ page }) => {
    await openEdit(page);
    const bar = page.getByRole('region', { name: 'Layout' });
    // Wide enough to read a layout's name in, whatever else the row holds.
    const picker = await bar.getByRole('combobox', { name: 'Layout' }).boundingBox();
    expect(picker?.width ?? 0).toBeGreaterThanOrEqual(144);

    // Beside Save and Copy, the name of a layout that comes with the app keeps room to be read.
    const name = await bar.getByRole('textbox', { name: 'Name', exact: true }).boundingBox();
    expect(name?.width ?? 0).toBeGreaterThanOrEqual(144);

    // Save as copy sits by Save, and still fits on the screen.
    const copy = bar.getByRole('button', { name: 'Save as copy' });
    await expect(copy).toBeVisible();
    const box = await copy.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport).toBeTruthy();
    if (!box || !viewport) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(await smallTargets(page, '#analyze-toolbar')).toEqual([]);
    // Magic Romak's language chips, in the Summary, are tapped as much.
    expect(await smallTargets(page, '.lb-edit-summary .lb-language-chips')).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("the bar's buttons are by the name, where an edit leaves them", async ({ page }) => {
    await openEdit(page);
    const bar = page.getByRole('region', { name: 'Layout' });
    const box = async (control: Locator) => {
      const b = await control.boundingBox();
      if (!b) throw new Error('not drawn');
      return b;
    };
    const name = bar.getByRole('textbox', { name: 'Name', exact: true });
    const save = bar.getByRole('button', { name: 'Save', exact: true });
    const copy = bar.getByRole('button', { name: 'Save as copy' });
    const height = async () => (await box(bar)).height;
    const before = await height();
    const named = await box(name);
    // The name keeps room to be read beside them.
    expect(named.width).toBeGreaterThanOrEqual(96);
    const narrow = (page.viewportSize()?.width ?? 0) < 360;
    for (const button of [save, copy, bar.getByRole('button', { name: 'Settings' })]) {
      const b = await box(button);
      if (narrow) {
        // The narrowest phone has no room beside it: they are on a line of their own under it.
        expect(b.y).toBeGreaterThanOrEqual(named.y + named.height);
      } else {
        expect(Math.abs(b.y + b.height / 2 - (named.y + named.height / 2))).toBeLessThanOrEqual(4);
        expect(b.x).toBeGreaterThanOrEqual(named.x + named.width);
      }
    }

    // An edit brings the unsaved mark and Cancel to the name's line: no button moves, and the bar
    // is as tall as it was, on the narrowest phone too. Places are taken from the bar's corner, as
    // the page may scroll: the edit selects the key, and on a phone its editor is brought into view
    // with a smooth scroll. Both boxes are read in one frame, as two reads apart would each catch
    // the page at another point of that scroll.
    const inBar = async (control: Locator) => {
      const at = await bar.elementHandle();
      return control.evaluate((el, corner) => {
        const b = el.getBoundingClientRect();
        const a = (corner as Element).getBoundingClientRect();
        return { x: b.x - a.x, y: b.y - a.y, width: b.width, height: b.height };
      }, at);
    };
    const saveAt = await inBar(save);
    const nameAt = await inBar(name);
    await page.getByRole('button', { name: /^Key LHI:/ }).press('Delete');
    const cancel = bar.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeVisible();
    const c = await inBar(cancel);
    expect(Math.abs(c.y + c.height / 2 - (nameAt.y + nameAt.height / 2))).toBeLessThanOrEqual(4);
    expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(24);
    const saveNow = await inBar(save);
    expect(Math.abs(saveNow.x - saveAt.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(saveNow.y - saveAt.y)).toBeLessThanOrEqual(1);
    expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(1);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('a phone of 360×640 has the board and its layer navigator in sight on every tab that draws it', async ({
    page,
  }) => {
    // A small phone still in wide use: the larger ones have more room.
    await page.setViewportSize({ width: 360, height: 640 });
    await openEdit(page);
    for (const tab of ['Board', 'Combos', 'Special Behaviors']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      const keys = await page.locator('#kb-analyze').boundingBox();
      const nav = await page.getByRole('group', { name: 'Layers' }).boundingBox();
      const header = await page.locator('header.sticky').first().boundingBox();
      expect(keys && nav && header, tab).toBeTruthy();
      if (!keys || !nav || !header) return;
      // Under the sticky header, and over the bottom of the screen.
      expect.soft(keys.y, tab).toBeGreaterThanOrEqual(header.y + header.height);
      expect.soft(nav.y + nav.height, tab).toBeLessThanOrEqual(640);
    }
  });

  test("a custom layout's buttons stay where they are when it is edited, at every width of a touch screen", async ({
    page,
  }) => {
    test.slow();
    await openEdit(page);
    const bar = page.getByRole('region', { name: 'Layout' });
    // A copy is a custom layout: it has Submit, the most a bar holds but for a change proposed.
    await bar.getByRole('button', { name: 'Save as copy' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Save copy' }).tap();
    await expect(bar.getByRole('button', { name: 'Submit' })).toBeVisible({ timeout: 20_000 });
    expect(await orderInBar(bar)).toEqual([
      'Save',
      'Save as copy',
      'Submit',
      'Settings',
      'Layout',
      'New variant',
      'Compare',
      'Share',
    ]);
    for (const width of TOUCH_WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => window.scrollTo(0, 0));
      const before = await placesInBar(bar);
      expect.soft(Object.keys(before.at), `${width}px`).toHaveLength(7);
      await page.getByRole('button', { name: /^Key LHI:/ }).press('Delete');
      const cancel = bar.getByRole('button', { name: 'Cancel' });
      await expect(cancel).toBeVisible();
      expect.soft(await placesInBar(bar), `${width}px`).toEqual(before);
      const name = await bar.getByRole('textbox', { name: 'Name', exact: true }).boundingBox();
      expect.soft(name?.width ?? 0, `${width}px`).toBeGreaterThanOrEqual(64);
      expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      await cancel.tap();
      await expect(cancel).toBeHidden();
    }
  });

  test("a variant's buttons stay where they are when it is edited, at every width of a touch screen", async ({
    page,
  }) => {
    test.slow();
    await openEdit(page);
    const bar = page.getByRole('region', { name: 'Layout' });
    await bar.getByRole('button', { name: 'New variant' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Create variant' }).tap();
    const promote = bar.getByRole('button', { name: 'Promote' });
    await expect(promote).toBeVisible({ timeout: 20_000 });
    const picker = bar.getByRole('combobox', { name: 'Layout' });
    for (const width of TOUCH_WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => window.scrollTo(0, 0));
      const before = await placesInBar(bar);
      expect.soft(Object.keys(before.at), `${width}px`).toHaveLength(7);
      await page.getByRole('button', { name: /^Key LHI:/ }).press('Delete');
      const cancel = bar.getByRole('button', { name: 'Cancel' });
      await expect(cancel).toBeVisible();
      expect.soft(await placesInBar(bar), `${width}px`).toEqual(before);
      const name = await bar.getByRole('textbox', { name: 'Name', exact: true }).boundingBox();
      expect.soft(name?.width ?? 0, `${width}px`).toBeGreaterThanOrEqual(64);
      expect
        .soft((await picker.boundingBox())?.width ?? 0, `${width}px`)
        .toBeGreaterThanOrEqual(144);
      expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      await cancel.tap();
      await expect(cancel).toBeHidden();
    }
    expect(await smallTargets(page, '#analyze-toolbar')).toEqual([]);
  });

  test('a word typed takes the row on a phone, its presses inside its card', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openEdit(page);
    await page.getByLabel('How is this typed?').fill('ação');
    const word = page.getByRole('region', { name: 'A word, typed', exact: true });
    await expect(word.getByRole('list', { name: 'Presses' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Key', exact: true })).toBeHidden();
    expect(await word.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    await expect(page.getByRole('group', { name: 'Edit LHI' })).toBeVisible();
    const board = page.getByRole('region', { name: 'Board', exact: true });
    // Selecting a key scrolls to the inspector on phones. Compare both viewport-relative edges
    // in a single browser evaluation so a scroll frame cannot land between the two measurements.
    await expect(board).toBeVisible();
    expect(
      await word.evaluate(
        (w, b) => w.getBoundingClientRect().bottom - b.getBoundingClientRect().top,
        await board.elementHandle(),
      ),
    ).toBeLessThanOrEqual(0);
    await expect(board.getByRole('region', { name: 'Summary' })).toBeVisible();
    await expect(word.getByRole('textbox')).toHaveValue('ação');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('the layer navigator fits an iPhone SE with no sideways scroll', async ({ page }) => {
    await openEdit(page);
    const nav = page.getByRole('group', { name: 'Layers' });
    await expect(nav.getByRole('button', { name: 'Next layer' })).toBeVisible();
    const box = await nav.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport).toBeTruthy();
    if (!box || !viewport) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    // Stepping to another layer must not push the page sideways either.
    await nav.getByRole('button', { name: 'Next layer' }).click();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('the layer arrows stay put as names of different lengths turn', async ({ page }) => {
    await openEdit(page);
    const nav = page.getByRole('group', { name: 'Layers' });
    const previous = nav.getByRole('button', { name: 'Previous layer' });
    const next = nav.getByRole('button', { name: 'Next layer' });
    const where = async () => {
      const [p, n] = [await previous.boundingBox(), await next.boundingBox()];
      return `${Math.round(p?.x ?? -1)} ${Math.round(n?.x ?? -1)}`;
    };
    // Magic Romak's layer names run from Alpha 1 to Ç extension in length: a second tap lands where
    // the first did.
    const names: string[] = [];
    const seen = new Set<string>();
    for (;;) {
      names.push(
        (await nav.locator('[data-testid="layer-name-slot"] > :first-child').textContent()) ?? '',
      );
      seen.add(await where());
      if ((await next.getAttribute('aria-disabled')) === 'true') break;
      await next.tap();
    }
    expect(new Set(names.map((n) => n.length)).size).toBeGreaterThan(1);
    expect([...seen]).toHaveLength(1);
  });
});

test.describe('at a desk', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout only');

  test('the board and the Summary have the page’s width until a key is selected, and then make room for its editor', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openEdit(page);
    const board = page.getByRole('region', { name: 'Board', exact: true });
    const keyboard = board.getByRole('group', { name: 'Keyboard layout' });
    const word = page.getByRole('region', { name: 'A word, typed', exact: true });
    const hint = page.getByRole('region', { name: 'Key', exact: true });
    const editorCard = page.getByRole('region', { name: 'Editor', exact: true });
    const tabs = page.getByRole('tablist', { name: 'Editor panels' });
    const summary = page.getByRole('region', { name: 'Summary', exact: true });
    const numbers = page.getByRole('region', { name: 'Key Numbers' });
    const inspector = page.getByRole('group', { name: 'Edit LHI' });
    const box = async (region: Locator) => {
      const bounds = await region.boundingBox();
      if (!bounds) throw new Error('panel is not drawn');
      return bounds;
    };
    const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
    // How far one panel starts below another's end: the gap of the page's cards, and nothing else.
    const under = (above: { y: number; height: number }, below: { y: number }) => {
      expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
      expect(below.y - above.y - above.height).toBeLessThanOrEqual(20);
    };
    // Wide desktops, then compact ones: the same places in both.
    for (const width of [1600, 1280, 1279, 1080, 1024]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      const [c, b, w, h, t, s] = await Promise.all(
        [editorCard, board, word, hint, tabs, summary].map(box),
      );
      expect(t.y + t.height).toBeLessThanOrEqual(w.y);
      expect(h.x + h.width).toBeLessThanOrEqual(w.x);
      under(c, b);
      near(b.x, c.x);
      near(b.width, c.width);
      near(s.x, b.x);
      near(s.width, b.width);
      under(b, s);
      if (width < 1280) {
        // The drawing itself must occupy the SVG's width, not merely the element around it.
        const k = await box(keyboard);
        const drawn = await keyboard.evaluate(
          (svg: SVGSVGElement) => svg.viewBox.baseVal.width * (svg.getScreenCTM()?.a ?? 0),
        );
        expect(k.width).toBeGreaterThan(b.width * 0.9);
        expect(drawn).toBeGreaterThan(k.width * 0.98);
      }

      await page.getByRole('button', { name: /^Key LHI:/ }).click();
      await expect(inspector).toBeVisible();
      await expect(
        numbers.getByRole('heading', { name: 'Key Numbers · t / ⇧ (LHI) on Alpha 1' }),
      ).toBeVisible();
      const [b2, e, n, s2, h2, w2] = await Promise.all(
        [board, inspector, numbers, summary, hint, word].map(box),
      );
      // The Key hint ends where the board does, and the word starts where the editor's card does.
      near(h2.x + h2.width, b2.x + b2.width);
      near(w2.x, (await box(page.locator('.lb-edit-editor-slot'))).x);
      near(b2.x, b.x);
      near(b2.y, b.y);
      expect(b2.width).toBeLessThan(b.width * 0.7);
      expect(b2.width).toBeGreaterThan(b.width * 0.6);
      // The editor starts level with the board, and ends where the page does.
      expect(e.x).toBeGreaterThanOrEqual(b2.x + b2.width);
      expect(e.y - b2.y).toBeLessThanOrEqual(20);
      expect(e.x + e.width).toBeLessThanOrEqual(b.x + b.width + 1);
      // The key's numbers, then the Summary, right under the board and as wide as it.
      for (const figures of [n, s2]) {
        near(figures.x, b2.x);
        near(figures.width, b2.width);
      }
      under(b2, n);
      under(n, s2);
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      await page.getByRole('button', { name: 'Close the key editor' }).click();
      await expect(numbers).toHaveCount(0);
      expect(await box(board)).toEqual(b);
      near((await box(summary)).width, s.width);
    }
  });

  for (const width of [1440, 1080]) {
    test(`an editor that grows past the panels beside it moves none of them, at ${width}px`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height: 800 });
      await openEdit(page);
      await page.getByRole('button', { name: /^Key LHI:/ }).click();
      const inspector = page.getByRole('group', { name: 'Edit LHI' });
      const regions = [
        page.getByRole('region', { name: 'Board', exact: true }),
        page.getByRole('region', { name: 'Key Numbers' }),
        page.getByRole('region', { name: 'Summary', exact: true }),
      ];
      const tops = () =>
        Promise.all(
          regions.map((it) => it.evaluate((el) => el.getBoundingClientRect().y + scrollY)),
        );
      const height = () => inspector.evaluate((el) => el.getBoundingClientRect().height);
      await inspector.getByRole('button', { name: 'Adaptive', exact: true }).click();
      await expect(inspector.getByRole('button', { name: 'Add branch' })).toBeVisible();
      await expect(page.getByText('updating…')).toHaveCount(0, { timeout: 30_000 });
      const before = await tops();
      const short = await height();
      // Branches with nothing in them yet change nothing the layout types, so only the editor grows.
      for (let i = 0; i < 12; i++)
        await inspector.getByRole('button', { name: 'Add branch' }).click();
      expect(await height()).toBeGreaterThan(short + 800);
      await expect(page.getByText('updating…')).toHaveCount(0, { timeout: 30_000 });
      expect(await tops()).toEqual(before);
      // What comes after them all, the page's other numbers, waits for the taller of the two columns.
      const rest = await page
        .locator('.lb-edit-results')
        .evaluate((el) => el.getBoundingClientRect().y);
      const end = await inspector.evaluate((el) => el.getBoundingClientRect().bottom);
      expect(rest).toBeGreaterThanOrEqual(end);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test('the typed word stays above the board and keeps its state as selection changes', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openEdit(page);
    const board = page.getByRole('region', { name: 'Board', exact: true });
    const word = page.getByRole('region', { name: 'A word, typed', exact: true });
    const field = word.getByRole('textbox');
    const toggle = word.getByRole('button', { name: 'A word, typed', exact: true });
    const bottom = async (region: Locator) => {
      const bounds = await region.boundingBox();
      if (!bounds) throw new Error('panel is not drawn');
      return bounds.y + bounds.height;
    };
    const aligned = async () => {
      expect(await bottom(word)).toBeLessThanOrEqual((await board.boundingBox())!.y);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    };
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    const text = 'hello world '.repeat(12).trim();
    await field.fill(text);
    await expect(word.getByRole('list', { name: 'Presses' })).toBeVisible();
    await aligned();
    await toggle.click();
    await expect(field).toBeHidden();
    await aligned();
    await page.getByRole('button', { name: 'Close the key editor' }).click();
    await expect(field).toBeHidden();
    await toggle.click();
    await expect(field).toHaveValue(text);
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    await expect(field).toHaveValue(text);
    await aligned();
  });

  test('key numbers name the selected binding, position and layer as they change', async ({
    page,
  }) => {
    await openEdit(page);
    const numbers = page.getByRole('region', { name: 'Key Numbers' });
    const heading = numbers.getByRole('heading');
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    await expect(heading).toHaveAccessibleName('Key Numbers · t / ⇧ (LHI) on Alpha 1');
    await page.getByRole('button', { name: /^Key R0:/ }).click();
    await expect(heading).toContainText('(R0) on Alpha 1');
    await page.getByRole('button', { name: 'Next layer' }).click();
    const layerName = await page
      .locator('[data-testid="layer-name-slot"] > :first-child')
      .textContent();
    expect(layerName).not.toBe('Alpha 1');
    await expect(heading).toContainText(`R0`);
    await expect(heading).toContainText(`on ${layerName}`);
    await page.getByRole('button', { name: /^Key R0:/ }).press('Delete');
    // An empty binding still identifies its position and layer rather than the previous symbol.
    await expect(heading).toHaveAccessibleName(`Key Numbers · R0 on ${layerName}`);
  });

  test('Summary contains the only Undo and Redo controls and reports edits', async ({ page }) => {
    await openEdit(page);
    const summary = page.getByRole('region', { name: 'Summary' });
    const undo = summary.getByRole('button', { name: 'Undo', exact: true });
    const redo = summary.getByRole('button', { name: 'Redo', exact: true });
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Redo', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    await page.getByRole('button', { name: /^Key LHI:/ }).press('Delete');
    await expect(summary).toContainText(/Effort [\d.]+ .*no longer types t/, { timeout: 30_000 });
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(summary).toContainText(/now types t/, { timeout: 30_000 });
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(summary).toContainText(/no longer types t/, { timeout: 30_000 });
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const cut = await summary.evaluate((el) =>
      [...el.querySelectorAll('.lb-stat, .lb-last-change')]
        .filter((box) => box.scrollWidth > box.clientWidth + 1)
        .map((box) => box.textContent),
    );
    expect(cut).toEqual([]);
  });

  test('the board stays available under every editor tab at desktop widths', async ({ page }) => {
    await openEdit(page);
    const board = page.getByRole('region', { name: 'Board', exact: true });
    const tabs = page.getByRole('region', { name: 'Editor', exact: true });
    const summary = page.getByRole('region', { name: 'Summary' });
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const initial = (await board.boundingBox())!;
      for (const tab of await tabs.getByRole('tab').all()) {
        await tab.click();
        const where = `${width}px ${await tab.innerText()}`;
        const [b, e, s] = await Promise.all([board, tabs, summary].map((it) => it.boundingBox()));
        if (!b || !e || !s) throw new Error(`${where}: panels not drawn`);
        expect.soft(b.x, where).toBe(initial.x);
        expect.soft(b.width, where).toBe(initial.width);
        expect.soft(b.y, where).toBeGreaterThanOrEqual(e.y + e.height);
        expect.soft(s.y, where).toBeGreaterThanOrEqual(b.y + b.height);
        expect.soft(await overflow(page), where).toBeLessThanOrEqual(0);
      }
    }
  });

  test('Swap with… brings the whole board into view, though the page was scrolled past its top', async ({
    page,
  }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    const editor = page.getByRole('group', { name: 'Edit LHI' });
    const swap = editor.getByRole('button', { name: 'Swap with…' });
    // The page scrolled until the top of the board is 10px under the sticky header: on the screen,
    // so that no scroll is needed to see it, though the header hides its top.
    const header = await page.locator('header.sticky').first().boundingBox();
    const headerBottom = (header?.y ?? 0) + (header?.height ?? 0);
    const board = await page.locator('.lb-board-area').boundingBox();
    await page.evaluate(
      (y) => window.scrollTo(0, y),
      Math.round((board?.y ?? 0) - headerBottom + 10),
    );
    // The premise, which a click's own scroll to its button must not be left to make: the board is
    // cut by the header while the button is clear of it.
    expect((await page.locator('.lb-board-area').boundingBox())?.y ?? 0).toBeLessThan(headerBottom);
    expect((await swap.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(headerBottom);
    await swap.click();
    await expectBoardWhole(page);
  });

  test('a click on a key selects it, where a drag would move it', async ({ page }) => {
    await openEdit(page);
    await page.getByRole('button', { name: /^Key LHI:/ }).click();
    await expect(page.getByRole('group', { name: 'Edit LHI' })).toBeVisible();
  });

  // Its place between Save and Submit, which a custom layout alone has, is a unit test's
  // (analyze-duplicate.test.tsx): this one is of where it is drawn.
  test('Save as copy follows Save on one row, and the picker sits beside Compare', async ({
    page,
  }) => {
    await openEdit(page);
    const bar = page.getByRole('region', { name: 'Layout' });
    const box = async (control: Locator) => {
      const b = await control.boundingBox();
      if (!b) throw new Error('not drawn');
      return b;
    };
    const centre = async (control: Locator) => {
      const b = await box(control);
      return b.y + b.height / 2;
    };
    const save = bar.getByRole('button', { name: 'Save', exact: true });
    const copy = bar.getByRole('button', { name: 'Save as copy' });
    const named = [await centre(save), await centre(copy)];
    for (const y of named) expect(Math.abs(y - named[0])).toBeLessThanOrEqual(2);
    expect((await box(copy)).x).toBeGreaterThan((await box(save)).x);
    const row = [
      await centre(bar.getByRole('combobox', { name: 'Layout' })),
      await centre(bar.getByRole('button', { name: 'Compare' })),
    ];
    for (const y of row) expect(Math.abs(y - row[0])).toBeLessThanOrEqual(2);
  });
});
