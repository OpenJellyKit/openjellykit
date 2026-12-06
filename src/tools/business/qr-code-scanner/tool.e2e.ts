import { toBuffer } from 'qrcode';
import { expect, makeHeic, makePng, openTool, test, watchPage } from '@e2e/support';

test('reads a Wi-Fi code from a picture without opening anything', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/qr-code-scanner');
  const png = await toBuffer('WIFI:T:WPA;S:Café Guest;P:sunny\\;window-42;;', {
    margin: 4,
    scale: 8,
  });
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'code.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Found a QR code: Wi-Fi network').first()).toBeVisible();
  await expect(page.getByText('sunny;window-42', { exact: true })).toBeVisible();
  await expect(page.getByText('Café Guest', { exact: true })).toBeVisible();
  watch.assertClean();
});

test('says so when a picture has no code in it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/qr-code-scanner');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: makePng(64, 64) });
  await expect(page.getByText('No QR code could be read in this picture.')).toBeVisible();
  watch.assertClean();
});

test('opens an iPhone HEIC photo in every browser and looks for a code in it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/qr-code-scanner');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'photo.heic', mimeType: 'image/heic', buffer: makeHeic(64, 64) });
  // Decoded and searched: a plain photo holds no code, which is said in words.
  await expect(page.getByText('No QR code could be read in this picture.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('This browser could not read that image.')).toHaveCount(0);
  watch.assertClean();
});
