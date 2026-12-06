import { expect, openTool, test, watchPage } from '@e2e/support';

test('sets the checkboxes from a typed mode', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/chmod-calculator');
  await expect(page.getByText('755 is rwxr-xr-x').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Set from octal or symbolic' }).fill('-rw-r-----');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('640 is rw-r-----').first()).toBeVisible();
  await expect(page.getByLabel('Owner: execute')).not.toBeChecked();
  await page.getByRole('textbox', { name: 'Set from octal or symbolic' }).fill('999');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('“999” is not a mode.', { exact: false })).toBeVisible();
  watch.assertClean();
});
