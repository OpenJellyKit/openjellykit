import { firefox } from '@playwright/test';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('makes an animated GIF the size of the first image', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/gif-maker');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'frame-1.png', mimeType: 'image/png', buffer: makePng(40, 20) },
    { name: 'frame-2.png', mimeType: 'image/png', buffer: makePng(20, 40) },
  ]);
  await page.getByRole('button', { name: 'Make GIF' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download animation.gif' }).click(),
  );
  expect(file.bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a');
  expect(file.bytes.readUInt16LE(6)).toBe(40);
  expect(file.bytes.readUInt16LE(8)).toBe(20);
  expect(file.bytes.includes(Buffer.from('NETSCAPE2.0'))).toBe(true);
  watch.assertClean();
});

test('refuses to make a GIF of noise when fingerprinting protection alters the canvas', async ({
  browserName,
}) => {
  test.skip(browserName !== 'firefox', 'resistFingerprinting is a Firefox preference');
  // Tor Browser, Mullvad Browser and LibreWolf turn this on: canvas reads come back as noise.
  const browser = await firefox.launch({
    firefoxUserPrefs: { 'privacy.resistFingerprinting': true },
  });
  try {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await openTool(page, 'image/gif-maker');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'frame-1.png', mimeType: 'image/png', buffer: makePng(40, 20) },
      { name: 'frame-2.png', mimeType: 'image/png', buffer: makePng(40, 20) },
    ]);
    await page.getByRole('button', { name: 'Make GIF' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      "This browser's fingerprinting protection is changing the picture's pixels",
    );
    await expect(page.getByRole('button', { name: 'Download animation.gif' })).toHaveCount(0);
  } finally {
    await browser.close();
  }
});
