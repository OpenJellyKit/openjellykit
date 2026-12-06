import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('puts five pages on two A4 sheets, four to a sheet', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-n-up');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(5, 100),
  });
  await expect(page.getByText('5 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Put pages together' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save slides-4-up.pdf', exact: true }).click(),
  );
  expect(await pdfPageWidths(saved.bytes)).toEqual([595.28, 595.28]);
  watch.assertClean();
});
