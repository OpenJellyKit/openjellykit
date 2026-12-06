import {
  canEncode,
  decodedRed,
  expect,
  makeHeic,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

test('converts HEIC to WebP where the browser writes WebP, or honestly falls back to PNG', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/heic-to-webp');
  const writesWebp = await canEncode(page, 'image/webp');

  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32),
  });
  await expect(page.getByText('HEIC, 48 × 32 px')).toBeVisible({ timeout: 30_000 });

  if (writesWebp) {
    await expect(page.getByLabel('Save as')).toHaveValue('webp');
    await page.getByRole('button', { name: 'Convert images' }).click();
    const webp = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save photo.webp', exact: true }).click({ timeout: 30_000 }),
    );
    expect(webp.name).toBe('photo.webp');
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const decoded = await decodedRed(page, webp.bytes);
    expect({ width: decoded.width, height: decoded.height }).toEqual({ width: 48, height: 32 });
  } else {
    await expect(
      page.getByText('This browser cannot save WebP images, so PNG is selected instead.'),
    ).toBeVisible();
    await expect(page.getByLabel('Save as')).toHaveValue('png');
    await page.getByRole('button', { name: 'Convert images' }).click();
    const png = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save photo.png', exact: true }).click({ timeout: 30_000 }),
    );
    expect(pngSize(png.bytes)).toEqual({ width: 48, height: 32 });
    await expect(page.getByRole('button', { name: 'Save photo.webp', exact: true })).toHaveCount(0);
  }
  watch.assertClean();
});
