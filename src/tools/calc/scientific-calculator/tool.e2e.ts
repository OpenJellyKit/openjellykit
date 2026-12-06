import { expect, openTool, test, watchPage } from '@e2e/support';

test('evaluates typed and tapped expressions and keeps a history', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/scientific-calculator');
  const input = page.getByRole('textbox', { name: 'Expression' });
  await input.fill('2 + 3 * 4');
  await expect(page.locator('output')).toHaveText('14');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Use 2 + 3 * 4 = 14 again' })).toBeVisible();

  await page.getByRole('button', { name: 'Times', exact: true }).click();
  await page.getByRole('button', { name: 'Digit 2' }).click();
  await expect(input).toHaveValue('ans*2');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.locator('output')).toHaveText('28');

  await input.fill('sin(30)');
  await expect(page.locator('output')).toHaveText('0.5');
  await input.fill('2 +');
  await expect(page.getByText('That expression is not complete or not valid.')).toBeVisible();
  watch.assertClean();
});
