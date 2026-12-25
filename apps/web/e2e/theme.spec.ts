import { expect, type Page, test } from '@playwright/test';
import sharp from 'sharp';

/** The mean lightness of the page's left edge as painted, 0 black to 255 white. */
async function paintedPage(page: Page): Promise<number> {
  const edge = await page.screenshot({ clip: { x: 0, y: 200, width: 4, height: 200 } });
  const { channels } = await sharp(edge).removeAlpha().greyscale().stats();
  return channels[0]?.mean ?? 0;
}

test.describe('in a browser that darkens every site', () => {
  test.use({ colorScheme: 'dark' });

  test('the light theme stays white', async ({ page, isMobile }) => {
    // What Edge's and Chrome's own dark mode for sites turns on. Computed styles do not show it:
    // only the pixels do.
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Emulation.setAutoDarkModeOverride', { enabled: true });
    await page.goto('/library?sample=10000');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'dark');

    if (isMobile) await page.getByText('Menu', { exact: true }).tap();
    await page.getByRole('button', { name: 'Light theme' }).click();
    await expect(root).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => paintedPage(page)).toBeGreaterThan(240);
  });
});
