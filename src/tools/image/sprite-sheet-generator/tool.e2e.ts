import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('packs images into a sheet with matching CSS', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/sprite-sheet-generator');
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('row');
  await page.getByRole('textbox', { name: 'Padding' }).fill('0');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'home.png', mimeType: 'image/png', buffer: makePng(16, 16) },
    { name: 'search.png', mimeType: 'image/png', buffer: makePng(24, 8) },
  ]);
  await page.getByRole('button', { name: 'Build sprite sheet' }).click();
  const sheet = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save sprite.png', exact: true }).click(),
  );
  expect(pngSize(sheet.bytes)).toEqual({ width: 40, height: 16 });
  const css = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save sprite.css', exact: true }).click(),
  );
  expect(css.bytes.toString('utf8')).toContain('.sprite-search {\n  width: 24px;');
  watch.assertClean();
});
