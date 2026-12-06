import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('puts every page on Letter paper', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/resize-pdf-pages');
  await page.getByLabel('Paper size').selectOption('letter');
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'notes.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
    ]);
  await expect(page.getByText('2 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Resize pages' }).click();
  const result = page.getByRole('region', { name: 'Files (1)' });
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const saved = await savedFile(page, () =>
    result.getByRole('button', { name: 'Save notes-resized.pdf', exact: true }).click(),
  );
  expect(await pdfPageWidths(saved.bytes)).toEqual([612, 612]);
  watch.assertClean();
});
