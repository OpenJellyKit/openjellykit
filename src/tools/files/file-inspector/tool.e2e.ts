import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('identifies a PNG and reads its dimensions', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/file-inspector');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'chart.png',
    mimeType: 'image/png',
    buffer: makePng(7, 5),
  });
  await expect(page.getByText('This is a PNG file, as its .png extension says.')).toBeVisible();
  await expect(page.getByText('7 × 5 px')).toBeVisible();
  await expect(page.getByText('00000000  89 50 4e 47', { exact: false })).toBeVisible();
  watch.assertClean();
});

test('the type check flags a renamed file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/file-type-detector');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: makePng(2, 2),
  });
  await expect(
    page.getByText('The extension says .pdf, but the content is PNG.', { exact: false }),
  ).toBeVisible();
  watch.assertClean();
});
