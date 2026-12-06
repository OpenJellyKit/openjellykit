import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('weaves fronts with reversed backs', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/interleave-pdf-scans');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'fronts.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 100) },
    { name: 'backs.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 500) },
  ]);
  await expect(page.getByText('3 pages')).toHaveCount(2);
  await page.getByRole('button', { name: 'Interleave' }).click();
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('fronts-interleaved.pdf');
  const saved = await savedFile(page, () =>
    result.getByRole('button', { name: 'Download fronts-interleaved.pdf' }).click(),
  );
  expect(await pdfPageWidths(saved.bytes)).toEqual([100, 520, 110, 510, 120, 500]);
  watch.assertClean();
});
