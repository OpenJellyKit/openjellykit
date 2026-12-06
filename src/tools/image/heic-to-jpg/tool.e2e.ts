import { unzipSync } from 'fflate';
import {
  expect,
  jpegSize,
  makeHeic,
  makePng,
  openTool,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

test('converts rotated HEIC and HEIF photos to upright JPEGs in a batch', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/heic-to-jpg');
  await expect(page.getByLabel('Save as')).toHaveValue('jpeg');
  await expect(page.getByLabel('Quality')).toHaveValue('90');

  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'photo.heic',
      mimeType: 'image/heic',
      buffer: makeHeic(48, 32, { rotation: 90 }),
    },
    {
      name: 'second.heif',
      mimeType: 'image/heif',
      buffer: makeHeic(32, 16),
    },
  ]);

  await expect(page.getByText('HEIC, 32 × 48 px')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('HEIC, 32 × 16 px')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Convert images' }).click();

  const first = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo.jpg', exact: true }).click({ timeout: 30_000 }),
  );
  expect(first.name).toBe('photo.jpg');
  expect(jpegSize(first.bytes)).toEqual({ width: 32, height: 48 });

  const archive = await savedFile(page, () =>
    page.getByRole('button', { name: /Save all as ZIP/ }).click(),
  );
  expect(archive.name).toBe('converted-images.zip');
  const entries = unzipSync(archive.bytes);
  expect(Object.keys(entries).sort()).toEqual(['photo.jpg', 'second.jpg']);
  expect(jpegSize(Buffer.from(entries['photo.jpg']!))).toEqual({ width: 32, height: 48 });
  expect(jpegSize(Buffer.from(entries['second.jpg']!))).toEqual({ width: 32, height: 16 });
  watch.assertClean();
});

test('refuses files that are not HEIC or HEIF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/heic-to-jpg');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(32, 32),
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Convert images' })).toHaveCount(0);
  watch.assertClean();
});
