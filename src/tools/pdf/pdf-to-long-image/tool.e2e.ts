import { unzipSync } from 'fflate';
import { expect, jpegSize, makePdf, openTool, pngSize, savedFile, test } from '@e2e/support';

test('stitches three pages into one picture of the planned size', async ({ page }) => {
  await openTool(page, 'pdf/pdf-to-long-image');
  // Pages 100, 110 and 120 points wide, 200 tall, at 1080 px with a 16 px gap:
  // 2160 + 16 + 1964 + 16 + 1800 = 5956 px tall.
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'scan.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 100) },
    ]);
  await expect(page.getByText('scan.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Make long image' }).click();
  const download = page.getByRole('button', { name: 'Download image' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('scan-long.jpg');
  expect(jpegSize(saved.bytes)).toEqual({ width: 1080, height: 5956 });
});

test('splits between pages into numbered parts and says why', async ({ page }) => {
  await openTool(page, 'pdf/pdf-to-long-image');
  // Pages 10, 20 and 30 points wide, 200 tall: at 1080 px the first would be 21,600 px tall,
  // more than any browser draws in one picture, and the next two do not fit together.
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'scan.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 10) },
    ]);
  await expect(page.getByText('scan.pdf')).toBeVisible();
  await page.getByRole('group', { name: 'Save as' }).getByText('PNG', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'PNG' })).toBeChecked();
  await page.getByRole('button', { name: 'Make long image' }).click();
  const download = page.getByRole('button', { name: 'Download parts (.zip)' });
  await expect(download).toBeVisible({ timeout: 90_000 });
  await expect(
    page.getByText(/split between pages, never through one, into 3 pictures/),
  ).toBeVisible();
  await expect(page.getByText(/scaled down to .* pixels tall and centred: page 1\./)).toBeVisible();

  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('scan-long.zip');
  const files = unzipSync(new Uint8Array(saved.bytes));
  expect(Object.keys(files)).toEqual([
    'scan-long-01-of-3.png',
    'scan-long-02-of-3.png',
    'scan-long-03-of-3.png',
  ]);
  const sizes = Object.values(files).map((bytes) => pngSize(Buffer.from(bytes)));
  for (const size of sizes) {
    expect(size.width).toBe(1080);
    expect(size.height).toBeLessThanOrEqual(16_384);
  }
  // The third page alone: 200 × 1080 / 30 = 7200 px tall.
  expect(sizes[2]).toEqual({ width: 1080, height: 7200 });
});
