import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('packs four PNG sizes into one ICO file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-to-ico');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(300, 200) });
  await expect(page.getByText('300 × 200 px')).toBeVisible();
  await page.getByRole('button', { name: 'Make ICO files' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo.ico', exact: true }).click(),
  );
  const bytes = Buffer.from(file.bytes);
  expect([...bytes.subarray(0, 6)]).toEqual([0, 0, 1, 0, 4, 0]);
  const sizes = [0, 1, 2, 3].map((i) => {
    const at = 6 + 16 * i;
    const offset = bytes.readUInt32LE(at + 12);
    const length = bytes.readUInt32LE(at + 8);
    return pngSize(bytes.subarray(offset, offset + length)).width;
  });
  expect(sizes).toEqual([16, 32, 48, 256]);
  watch.assertClean();
});
