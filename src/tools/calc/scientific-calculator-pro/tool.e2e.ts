import { expect, openTool, test, watchPage } from '@e2e/support';

test('evaluates, stores in memory and reuses it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/scientific-calculator-pro');
  const expression = page.getByRole('textbox', { name: 'Expression' });
  await expect(expression).toHaveValue('2 × sin(30) + nCr(10, 3)');
  await expect(page.getByText('121', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Store in A' }).click();
  await expect(page.getByLabel('Memory A')).toHaveValue('121');

  await expression.fill('A');
  await page.getByRole('button', { name: 'Insert sinh' }).click();
  await expect(expression).toHaveValue('Asinh(');
  await expression.fill('A / 11 + sinh(0)');
  await expect(page.getByText('11', { exact: true }).first()).toBeVisible();
  watch.assertClean();
});
