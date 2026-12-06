import type { Page } from '@playwright/test';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

/** A real JPEG, written by the browser's own encoder. */
async function makeJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ w, h }) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d')!;
      const gradient = context.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, '#2a6f97');
      gradient.addColorStop(1, '#f4a261');
      context.fillStyle = gradient;
      context.fillRect(0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.95);
    },
    { w: width, h: height },
  );
  return Buffer.from(dataUrl.split(',')[1] ?? '', 'base64');
}

test('gives a JPEG back for a JPEG by default', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-image-compressor');
  await expect(page.getByLabel('Save as')).toHaveValue('same');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'a.jpg',
    mimeType: 'image/jpeg',
    buffer: await makeJpeg(page, 320, 240),
  });
  await expect(page.getByText('320 × 240 px', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compress all' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save a-min.jpg', exact: true }).click(),
  );
  expect(jpg.name).toBe('a-min.jpg');
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  watch.assertClean();
});

test('compresses a PNG to a JPEG under a size target', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-image-compressor');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: makePng(320, 240),
  });
  await expect(page.getByText('320 × 240 px')).toBeVisible();
  await page.getByRole('radio', { name: 'A file size' }).check({ force: true });
  await page.getByLabel('Save as').selectOption('jpeg');
  await page.getByLabel('Largest file size').fill('4');
  await page.getByRole('button', { name: 'Compress all' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-min.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  expect(jpg.bytes.length).toBeLessThanOrEqual(4 * 1024);
  watch.assertClean();
});

test('says so when PNG is asked to meet a size target', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/batch-image-compressor');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(32, 32, { alpha: true }),
  });
  await page.getByRole('radio', { name: 'A file size' }).check({ force: true });
  await page.getByLabel('Save as').selectOption('png');
  await page.getByRole('button', { name: 'Compress all' }).click();
  await expect(page.getByRole('alert').first()).toContainText(
    'PNG is lossless, so it cannot be squeezed to a file size.',
  );
  watch.assertClean();
});
