import { expect, makePdf, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

test('continues the numbers from one file to the next', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-bates-numbering');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 300) },
    { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 300) },
  ]);
  await expect(page.getByText('2 pages')).toBeVisible();
  await expect(page.getByText('3 pages')).toBeVisible();
  await page.getByRole('textbox', { name: 'Prefix' }).fill('ACME');
  await page.getByRole('button', { name: 'Add Bates numbers' }).click();
  const zip = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save all as ZIP' }).click(),
  );
  const files = unzip(zip.bytes);
  expect(Object.keys(files).sort()).toEqual([
    'first-ACME000001-ACME000002.pdf',
    'second-ACME000003-ACME000005.pdf',
  ]);
  watch.assertClean();
});
