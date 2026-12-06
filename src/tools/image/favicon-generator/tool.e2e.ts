import {
  expect,
  makePng,
  openTool,
  otherWayToSave,
  savedFile,
  test,
  unzip,
  watchPage,
} from '@e2e/support';

test('builds the whole favicon package from a logo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/favicon-generator');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(300, 200) });
  await expect(page.getByText('300 × 200 px')).toBeVisible();
  const zip = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Download all icons (.zip)')).click(),
  );
  const names = Object.keys(unzip(zip.bytes)).sort();
  expect(names).toEqual([
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'apple-touch-icon.png',
    'favicon-16x16.png',
    'favicon-32x32.png',
    'favicon-tags.html',
    'favicon.ico',
    'site.webmanifest',
  ]);
  watch.assertClean();
});

test('the text preset draws letters with no logo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/text-favicon');
  await expect(page.getByRole('img', { name: 'Favicon preview showing “Ab”' })).toBeVisible();
  const ico = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Download favicon.ico')).click(),
  );
  // An icon directory with three images.
  expect([...ico.bytes.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
  watch.assertClean();
});
