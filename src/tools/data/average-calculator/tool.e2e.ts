import { expect, openTool, test, watchPage } from '@e2e/support';

test('averages a pasted list and names a bad item', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/average-calculator');
  const input = page.getByRole('textbox', { name: 'Numbers' });
  await input.fill('1, 2, 2, 7');
  await expect(page.getByText('Appears 2 times')).toBeVisible();
  await expect(page.getByText('12 ÷ 4 = 3')).toBeVisible();
  await input.fill('1, 2, ten');
  await expect(page.getByText('Item 3, “ten”, is not a number.')).toBeVisible();
  watch.assertClean();
});
