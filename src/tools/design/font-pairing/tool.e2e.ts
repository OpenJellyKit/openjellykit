import { expect, expectAccessible, openTool, test, watchPage } from '@e2e/support';

test('previews a pairing, reports the fonts in use and refuses unsafe names', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/font-pairing');
  const preview = page.getByRole('region', { name: 'Preview of the font pairing' });
  await expect(
    preview.getByRole('heading', { name: 'The quiet craft of setting type' }),
  ).toBeVisible();
  const family = await preview
    .getByRole('heading', { level: 2 })
    .evaluate((element) => getComputedStyle(element).fontFamily);
  expect(family.toLowerCase()).toContain('georgia');
  await expect(page.getByText(/^Heading: (shown in|none of the named fonts)/)).toBeVisible();
  await expect(page.getByText(/classic pairing/)).toBeVisible();

  await page
    .locator('label')
    .filter({ hasText: /^Cards$/ })
    .click();
  await expect(page.getByRole('radio', { name: 'Cards' })).toBeChecked();
  await expect(preview.getByRole('heading', { name: 'Linen notebook' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Body font' }).selectOption('custom');
  await page.getByRole('textbox', { name: 'Body font names' }).fill('Arial; color: red');
  await expect(page.getByText(/is not a font name this tool can use/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Body font names' }).fill('Arial, sans-serif');
  await expect(page.getByText(/--font-body: "Arial", sans-serif;/).first()).toBeVisible();
  await expectAccessible(page, 'font pairing with a custom body font');
  watch.assertClean();
});
