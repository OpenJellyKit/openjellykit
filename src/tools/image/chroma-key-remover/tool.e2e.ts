import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('keys a picture and saves a transparent PNG of the same size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/chroma-key-remover');
  // The fixture's green channel climbs from top to bottom, so its lower rows are green enough.
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'take.png', mimeType: 'image/png', buffer: makePng(40, 30) });
  await expect(page.getByText('40 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Remove screen' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save take-keyed.png', exact: true }).click(),
  );
  expect(pngSize(file.bytes)).toEqual({ width: 40, height: 30 });
  expect(file.bytes[25]).toBe(6);
  watch.assertClean();
});
