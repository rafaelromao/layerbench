import { expect, test } from '@playwright/test';

test('import layers with a keyboard or touch, keeping focus and the first new card in sight', async ({
  page,
  isMobile,
}) => {
  await page.goto('/analyze?layout=qwerty&corpus=en-general&sample=1000');
  await page.getByRole('tab', { name: 'Layers' }).click();
  const trigger = page.getByRole('button', { name: 'Import layers…' });
  const dialog = page.getByRole('dialog', { name: 'Import layers' });
  const picker = dialog.getByRole('combobox', { name: 'Source layout' });
  const submit = dialog.getByRole('button', { name: 'Import' });
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeDisabled();
  const before = page.url();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(picker).toBeFocused();
  await picker.selectOption('magic-romak');
  await dialog.getByRole('checkbox', { name: 'Numbers' }).check();
  await expect(submit).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(page.url()).toBe(before);
  await expect(undo).toBeDisabled();
  if (isMobile) await trigger.tap();
  else await trigger.press('Enter');
  await picker.selectOption('magic-romak');
  for (const name of ['Symbols', 'Numbers']) {
    const box = dialog.getByRole('checkbox', { name });
    if (isMobile) await box.tap();
    else await box.press('Space');
  }
  await expect(dialog.getByRole('status')).toContainText('Numbers, Symbols');
  await expect(submit).toBeEnabled();
  expect(
    await dialog.locator('.modal-box').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  if (isMobile) await submit.tap();
  else await submit.press('Enter');
  const first = page.getByLabel('Name of layer Numbers', { exact: true });
  await expect(first).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByRole('listitem', { name: 'Numbers', exact: true })).toBeFocused();
  await expect(undo).toBeEnabled();
});
