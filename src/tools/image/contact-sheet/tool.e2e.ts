import { expect, makePng, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('makes a one-page A4 PDF of thumbnails', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/contact-sheet');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: makePng(80, 60) },
    { name: 'second.png', mimeType: 'image/png', buffer: makePng(40, 90) },
  ]);
  await expect(page.getByText('40 × 90 px')).toBeVisible();
  await page.getByRole('button', { name: 'Make contact sheet' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download contact-sheet.pdf' }).click(),
  );
  const widths = await pdfPageWidths(file.bytes);
  expect(widths).toHaveLength(1);
  expect(widths[0]).toBeCloseTo(595.28, 1);
  watch.assertClean();
});
