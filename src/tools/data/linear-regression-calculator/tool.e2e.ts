import { expect, openTool, test, watchPage } from '@e2e/support';

test('fits the sample, predicts, and switches to a quadratic', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/linear-regression-calculator');
  await expect(page.getByText(/^y = 4\.\d+x \+ 4\d\.\d+, with R² = 0\.9\d+\.$/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Scatter plot of 12 points/ })).toBeVisible();

  const data = page.getByRole('textbox', { name: 'x and y values' });
  await data.fill('x, y\n0, 2\n1, 0\n2, 0\n3, 2\n4, 6');
  await page.getByRole('combobox', { name: 'Model' }).selectOption('2');
  await expect(page.getByText('y = x² − 3x + 2, with R² = 1.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Predict y at x =' }).fill('10');
  await expect(page.getByText('Predicted y at x = 10')).toBeVisible();
  await expect(page.getByText(/This x lies outside the data/)).toBeVisible();
  watch.assertClean();
});

test('names the line it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/linear-regression-calculator');
  await page.getByRole('textbox', { name: 'x and y values' }).fill('1, 2\n3, four');
  await expect(page.getByText('Line 2: “four” is not a number.')).toBeVisible();
  watch.assertClean();
});
