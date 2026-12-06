import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens as a packing slip with no price fields', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/packing-slip-generator');
  await expect(page.getByRole('combobox', { name: 'Document' })).toHaveValue('packing-slip');
  await expect(page.getByRole('textbox', { name: 'SKU' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Unit price' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Load a sample' }).click();
  const slip = page.getByRole('article', { name: 'Packing slip' });
  await expect(slip.getByRole('row', { name: /Total quantity 4/ })).toBeVisible();
  watch.assertClean();
});
