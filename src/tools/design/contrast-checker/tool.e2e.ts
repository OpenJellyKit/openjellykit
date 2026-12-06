import { expect, openTool, test, watchPage } from '@e2e/support';

test('grades a pair, suggests a fix and swaps the colors', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/contrast-checker');
  await page.getByRole('textbox', { name: 'Text color', exact: true }).fill('#777777');
  await expect(page.getByText('Contrast 4.47 : 1.').first()).toBeVisible();
  await expect(page.getByText('Text color for AA', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Swap colors' }).click();
  await expect(page.getByRole('textbox', { name: 'Text color', exact: true })).toHaveValue(
    '#ffffff',
  );
  await expect(page.getByRole('textbox', { name: 'Background color', exact: true })).toHaveValue(
    '#777777',
  );
  watch.assertClean();
});
