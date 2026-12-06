import { unzipSync } from 'fflate';
import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('cuts a panorama into three 1080 × 1350 slides and a seam guide', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/instagram-carousel-splitter');
  await expect(page.getByRole('radio', { name: 'Carousel slides' })).toBeChecked();
  await expect(page.getByRole('radio', { name: '1080 × 1350 (4:5)' })).toBeChecked();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'pano.png', mimeType: 'image/png', buffer: makePng(324, 135) });
  await expect(page.getByText('324 × 135 px')).toBeVisible();
  await page.getByRole('button', { name: 'Split image' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save all as ZIP/ }).click(),
  );
  const entries = unzipSync(file.bytes);
  expect(Object.keys(entries).sort()).toEqual([
    'pano-01.png',
    'pano-02.png',
    'pano-03.png',
    'pano-seams.jpg',
  ]);
  for (const name of ['pano-01.png', 'pano-02.png', 'pano-03.png']) {
    expect(pngSize(Buffer.from(entries[name]!))).toEqual({ width: 1080, height: 1350 });
  }
  watch.assertClean();
});
