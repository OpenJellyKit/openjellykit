import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('starts reversing the whole document', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/reverse-pdf-pages');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: await makePdf(4) });
  await expect(page.getByText('4 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Make PDF' }).click();
  const download = page.getByRole('button', { name: 'Save scan-reversed.pdf', exact: true });
  await expect(download).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  expect(await pdfPageWidths(saved.bytes)).toEqual([40, 30, 20, 10]);
  watch.assertClean();
});
