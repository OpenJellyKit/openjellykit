import { unzipSync } from 'fflate';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

const pngSize = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
};

test('resizes every image and returns one ZIP', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/batch-image-processor');
  await page.getByLabel('Save as').selectOption('png');
  await page.getByLabel('Max width').fill('100');
  await page.getByLabel('Max height').fill('100');
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: makePng(400, 200) },
    { name: 'small.png', mimeType: 'image/png', buffer: makePng(40, 30) },
    { name: 'wide.jpg.png', mimeType: 'image/png', buffer: makePng(50, 200) },
  ]);
  await page.getByRole('button', { name: 'Process all' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /Download processed-images\.zip/ }).click({ timeout: 30_000 }),
  );
  expect(saved.name).toBe('processed-images.zip');
  const files = unzipSync(new Uint8Array(saved.bytes));
  expect(Object.keys(files).sort()).toEqual(['small.png', 'wide.jpg.png', 'wide.png']);
  expect(pngSize(files['wide.png'] as Uint8Array)).toEqual({ width: 100, height: 50 });
  expect(pngSize(files['small.png'] as Uint8Array)).toEqual({ width: 40, height: 30 });
  expect(pngSize(files['wide.jpg.png'] as Uint8Array)).toEqual({ width: 25, height: 100 });
  watch.assertClean();
});
