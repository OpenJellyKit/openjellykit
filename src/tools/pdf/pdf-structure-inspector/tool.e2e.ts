import { expect, makePdf, openTool, test, watchPage } from '@e2e/support';

test('reports the structure of a dropped PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-structure-inspector');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) });
  await expect(page.getByText('PDF 1.7, 3 pages.').first()).toBeVisible();
  await expect(page.getByText('Tagged for accessibility').first()).toBeVisible();
  watch.assertClean();
});
