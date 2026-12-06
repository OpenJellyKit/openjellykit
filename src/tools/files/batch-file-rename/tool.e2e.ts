import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

test('previews new names and downloads the renamed files as a ZIP', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/batch-file-rename');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'IMG_7.JPG', mimeType: 'image/jpeg', buffer: Buffer.from('seven') },
    { name: 'IMG_12.JPG', mimeType: 'image/jpeg', buffer: Buffer.from('twelve') },
  ]);
  await page.getByRole('textbox', { name: 'Find' }).fill('IMG_');
  await page.getByRole('textbox', { name: 'Prefix' }).fill('trip-');
  await expect(page.getByRole('rowheader', { name: 'trip-7.JPG' })).toBeVisible();
  await expect(page.getByText('2 of 2 names will change.')).toBeVisible();

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download renamed files (.zip)' }).click(),
  );
  expect(saved.name).toBe('renamed-files.zip');
  expect(unzip(saved.bytes)).toEqual({ 'trip-7.JPG': 'seven', 'trip-12.JPG': 'twelve' });
  watch.assertClean();
});

test('marks clashing and forbidden names and blocks the download', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/batch-file-rename');
  await page.getByRole('button', { name: 'Load sample files' }).click();
  await page.getByRole('textbox', { name: 'Find' }).fill('notes');
  await page.getByRole('textbox', { name: 'Replace with' }).fill('a/b');
  await expect(page.getByText(/Contains characters not allowed/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download renamed files (.zip)' })).toBeDisabled();
  watch.assertClean();
});

test('reports an invalid regular expression in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/batch-file-rename');
  await page.getByRole('button', { name: 'Load sample files' }).click();
  await page.getByRole('switch', { name: 'Regular expression' }).click();
  await page.getByRole('textbox', { name: 'Find' }).fill('(unclosed');
  await expect(page.getByText('That regular expression is not valid.')).toBeVisible();
  watch.assertClean();
});
