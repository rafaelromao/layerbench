import { chromium, expect, test } from '@playwright/test';

/**
 * The hold against the rounding of a scaled display. Chromium rounds the page's height and the
 * viewport's each on its own, so the bottom the hook reads can be most of a pixel from where the
 * browser clamps the window. Playwright's emulated `deviceScaleFactor` gives whole offsets, so the
 * browser is started with the scale forced, and no emulated viewport.
 */

const PAGE = '/e2e/hold-place-fixture.html';

/** Page heights a tenth of a pixel or more apart, so each rounds its own way. */
const HEIGHTS = Array.from({ length: 30 }, (_, i) => i * 0.37);

for (const scale of [0.5, 0.67, 0.75, 0.8, 0.9, 1.1, 1.25, 1.75]) {
  test(`hold survives a banner leaving at the bottom of the page at display scale ${scale}`, async ({
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The scale is forced on a browser of its own');
    test.skip(
      process.env.E2E_PREVIEW === '1',
      'The fixture page is not part of the production preview',
    );

    const browser = await chromium.launch({
      args: [`--force-device-scale-factor=${scale}`],
      channel: process.env.E2E_CHANNEL || undefined,
    });
    try {
      // The project's emulated scale is taken back: Playwright refuses one with no viewport.
      const context = await browser.newContext({
        viewport: null,
        deviceScaleFactor: undefined,
        baseURL,
      });
      const page = await context.newPage();
      const frames = () =>
        page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
            ),
        );
      const top = () =>
        page.evaluate(() => document.getElementById('card-9')!.getBoundingClientRect().top);

      let widest = 0;
      const moved: string[] = [];
      for (const extra of HEIGHTS) {
        await page.goto(`${PAGE}?list=${extra}`);
        await page.getByRole('button', { name: 'Hold card 0' }).waitFor();
        await page.evaluate(() => {
          const banner = document.createElement('div');
          banner.id = 'banner';
          banner.style.height = '62px';
          document.getElementById('main')!.before(banner);
          window.scrollTo(0, document.documentElement.scrollHeight);
        });
        await page.getByRole('button', { name: 'Hold card 9' }).click();
        const held = await top();
        const bottomed = await page.evaluate(() => window.scrollY);

        await page.evaluate(() => document.getElementById('banner')!.remove());
        await frames();
        const { y, off } = await page.evaluate(() => ({
          y: window.scrollY,
          off: window.scrollY - (document.documentElement.scrollHeight - window.innerHeight),
        }));
        // The window was clamped, or this run says nothing about a clamp.
        expect(y).toBeLessThan(bottomed);
        widest = Math.max(widest, Math.abs(off));

        await page.evaluate(() => window.resort());
        await frames();
        const jump = (await top()) - held;
        if (Math.abs(jump) > 1) moved.push(`height +${extra}: off ${off}, card moved ${jump}`);
      }

      console.log(`[hold-scale] scale=${scale} widest offset from the bound=${widest}`);
      expect(moved).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
