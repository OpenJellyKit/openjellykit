import {
  canEncode,
  expect,
  jpegSize,
  makeHeic,
  makePng,
  openTool,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

test('converts a transparent PNG to JPEG, and to WebP where the browser writes it', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-converter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48, { alpha: true }),
  });
  await expect(page.getByText('PNG, 64 × 48 px')).toBeVisible();

  await page.getByLabel('Save as').selectOption('jpeg');
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');

  const webpOption = page.getByLabel('Save as').locator('option[value="webp"]');
  if (await canEncode(page, 'image/webp')) {
    await page.getByLabel('Save as').selectOption('webp');
    await page.getByRole('button', { name: 'Convert images' }).click();
    const webp = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save logo.webp', exact: true }).click(),
    );
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
  } else {
    // Safari's engine cannot write WebP: it is not offered, and the notice says so before any work.
    await expect(webpOption).toHaveCount(0);
    await expect(page.getByText('This browser cannot save WebP')).toBeVisible();
  }
  watch.assertClean();
});

test('a WebP route says, before any work, which format this browser saves instead', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/png-to-webp');
  const writesWebp = await canEncode(page, 'image/webp');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48, { alpha: true }),
  });
  if (writesWebp) {
    await expect(page.getByLabel('Save as')).toHaveValue('webp');
    await page.getByRole('button', { name: 'Convert images' }).click();
    const webp = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save logo.webp', exact: true }).click(),
    );
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
  } else {
    await expect(
      page.getByText('This browser cannot save WebP images, so PNG is selected instead.'),
    ).toBeVisible();
    await expect(page.getByLabel('Save as')).toHaveValue('png');
    await page.getByRole('button', { name: 'Convert images' }).click();
    const png = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save logo.png', exact: true }).click(),
    );
    expect(png.bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
    await expect(page.getByRole('button', { name: 'Save logo.webp', exact: true })).toHaveCount(0);
  }
  watch.assertClean();
});

test('offers only what this browser saves, and a preset starts on a format it can', async ({
  page,
}) => {
  // PNG to JPG chooses JPEG, which every browser writes: no replacement is needed.
  await openTool(page, 'image/png-to-jpg');
  const menu = page.getByLabel('Save as');
  await expect(menu).toHaveValue('jpeg');
  // A format this browser cannot write is not in the menu at all, so it cannot be chosen.
  const writesAvif = await canEncode(page, 'image/avif');
  await expect(menu.locator('option[value="avif"]')).toHaveCount(writesAvif ? 1 : 0);
  await expect(page.getByText(/is selected instead/)).toHaveCount(0);

  // JPG to WebP chooses WebP: where WebP cannot be written, the page says so before any work.
  await openTool(page, 'image/jpg-to-webp');
  if (await canEncode(page, 'image/webp')) {
    await expect(page.getByLabel('Save as')).toHaveValue('webp');
    await expect(page.getByText(/is selected instead/)).toHaveCount(0);
  } else {
    await expect(
      page.getByText('This browser cannot save WebP images, so PNG is selected instead.'),
    ).toBeVisible();
    await expect(page.getByLabel('Save as')).toHaveValue('png');
  }
});

test('where WebP cannot be written, a WebP preset never offers it and its first run saves', async ({
  page,
}) => {
  // Safari's engine cannot write WebP: make every browser's canvas behave so.
  await page.addInitScript(() => {
    const swap = (type?: string) => (type === 'image/webp' ? 'image/png' : type);
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      toBlob.call(this, callback, swap(type), quality);
    };
    // Every way out of a canvas, as there: the first render asks toDataURL, at once.
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (type, quality) {
      return toDataURL.call(this, swap(type), quality);
    };
    if (typeof OffscreenCanvas !== 'undefined') {
      const convert = OffscreenCanvas.prototype.convertToBlob;
      OffscreenCanvas.prototype.convertToBlob = function (options) {
        return convert.call(this, { ...options, type: swap(options?.type) });
      };
    }
  });
  await openTool(page, 'image/png-to-webp');
  await expect(
    page.getByText('This browser cannot save WebP images, so PNG is selected instead.'),
  ).toBeVisible();
  const menu = page.getByLabel('Save as');
  await expect(menu.locator('option[value="webp"]')).toHaveCount(0);
  await menu.selectOption('jpeg');
  await expect(menu).toHaveValue('jpeg');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48),
  });
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo.jpg', exact: true }).click(),
  );
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
});

test('saves a transparent PNG as a GIF in every browser, with see-through areas kept', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-converter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: makePng(64, 48, { alpha: true }),
  });
  await expect(page.getByText('PNG, 64 × 48 px')).toBeVisible();
  await page.getByLabel('Save as').selectOption('gif');
  await expect(page.getByLabel('Quality')).toHaveCount(0);
  await expect(page.getByLabel('Dithering')).toHaveValue('floyd-steinberg');
  await page.getByRole('button', { name: 'Convert images' }).click();
  const gif = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo.gif', exact: true }).click(),
  );
  expect(gif.bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');
  expect([gif.bytes.readUInt16LE(6), gif.bytes.readUInt16LE(8)]).toEqual([64, 48]);
  // The graphic control extension marks a see-through palette entry.
  const control = gif.bytes.indexOf(Buffer.from([0x21, 0xf9, 0x04]));
  expect(control).toBeGreaterThan(0);
  expect((gif.bytes[control + 3] ?? 0) & 1).toBe(1);
  // 32 × 48 opaque gradient colours do not fit one palette, and the page says so.
  await expect(page.getByRole('status').filter({ hasText: 'About the GIF files' })).toContainText(
    /logo\.png: the picture has [\d,]+ colours and the GIF keeps \d+/,
  );
  watch.assertClean();
});

test('converts a HEIC photo to JPEG in every browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-converter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'iphone.heic',
    mimeType: 'image/heic',
    buffer: makeHeic(48, 32, { rotation: 90 }),
  });
  await expect(page.getByText('HEIC, 32 × 48 px')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Save as').selectOption('jpeg');
  await page.getByRole('button', { name: 'Convert images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save iphone.jpg', exact: true }).click({ timeout: 30_000 }),
  );
  expect(jpegSize(jpg.bytes)).toEqual({ width: 32, height: 48 });
  watch.assertClean();
});
