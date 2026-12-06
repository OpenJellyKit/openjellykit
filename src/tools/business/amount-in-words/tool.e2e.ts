import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes a rupee amount in lakh and crore', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/amount-in-words');
  await page.getByRole('textbox', { name: 'Amount' }).fill('12,34,567');
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('INR');
  await page.getByText('Lakh, crore', { exact: true }).click();
  await expect(
    page.getByText('Twelve lakh thirty-four thousand five hundred sixty-seven rupees').first(),
  ).toBeVisible();
  watch.assertClean();
});
