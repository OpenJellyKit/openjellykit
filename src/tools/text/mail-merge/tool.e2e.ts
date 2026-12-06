import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('merges the sample and downloads one file per letter', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/mail-merge');
  await page.getByRole('button', { name: 'Load sample template and data' }).click();
  await expect(page.getByText('4 letters made, filling 6 placeholders in each.')).toBeVisible();
  await expect(page.getByText('Dear Grace,', { exact: false }).first()).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download as .zip' }).click(),
  );
  expect(saved.name).toBe('merged-letters.zip');
  expect(saved.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  watch.assertClean();
});

test('names a column the data does not have', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/mail-merge');
  await page.getByRole('textbox', { name: 'Template text' }).fill('Hello {{nmae}}');
  await page.getByRole('textbox', { name: 'CSV data' }).fill('name\nAda');
  await expect(page.getByText('There is no column called “nmae”.')).toBeVisible();
  watch.assertClean();
});
