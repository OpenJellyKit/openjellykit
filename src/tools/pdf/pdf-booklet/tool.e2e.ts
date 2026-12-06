import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('imposes six pages onto four landscape A4 sides', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-booklet');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'zine.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(6, 100),
  });
  await expect(page.getByText('6 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Make booklet' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save zine-booklet.pdf', exact: true }).click(),
  );
  expect(await pdfPageWidths(saved.bytes)).toEqual([841.89, 841.89, 841.89, 841.89]);
  watch.assertClean();
});
