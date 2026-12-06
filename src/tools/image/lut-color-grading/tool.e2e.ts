import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

const INVERT_CUBE = [
  'TITLE "Invert"',
  'LUT_3D_SIZE 2',
  '1 1 1',
  '0 1 1',
  '1 0 1',
  '0 0 1',
  '1 1 0',
  '0 1 0',
  '1 0 0',
  '0 0 0',
  '',
].join('\n');

test('grades a photo through a .cube file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/lut-color-grading');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 48) },
    { name: 'invert.cube', mimeType: '', buffer: Buffer.from(INVERT_CUBE) },
  ]);
  await expect(page.getByText('2 × 2 × 2 LUT')).toBeVisible();
  await page.getByRole('button', { name: 'Apply LUT' }).click();
  const result = page.getByRole('region', { name: 'Result' });
  const png = await savedFile(page, () =>
    result.getByRole('button', { name: 'Download photo-graded.png' }).click(),
  );
  expect(png.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  watch.assertClean();
});

test('uses a built-in look when there is no .cube file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/lut-color-grading');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: makePng(40, 30),
  });
  await page.getByRole('button', { name: 'Apply LUT' }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('photo-graded.png');
  watch.assertClean();
});

test('says so when only a .cube file is added', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/lut-color-grading');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'invert.cube',
    mimeType: '',
    buffer: Buffer.from(INVERT_CUBE),
  });
  await page.getByRole('button', { name: 'Apply LUT' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Add at least one photo to grade');
  watch.assertClean();
});
