import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('encodes a PNG as a data URI and an img tag with alt text', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-to-base64');
  const png = makePng(4, 3);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText(/PNG image encoded/)).toBeVisible();
  const uri = `data:image/png;base64,${png.toString('base64')}`;
  await expect(page.getByText(uri, { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Alt text for the HTML tag' }).fill('A "dot"');
  await expect(page.getByText(`<img src="${uri}" alt="A &quot;dot&quot;">`)).toBeVisible();
  watch.assertClean();
});
