import { expect, makePdf, openTool, test, watchPage } from '@e2e/support';

test('reports the version of a dropped PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-version-checker');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) });
  await expect(page.getByText('This file is PDF 1.7.').first()).toBeVisible();
  await expect(page.getByText('Not encrypted')).toBeVisible();
  watch.assertClean();
});
