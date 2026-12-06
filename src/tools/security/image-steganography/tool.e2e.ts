import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

const MESSAGE = 'Meet at the old bridge — 正午 🌉';

test('hides a message in a PNG and reads it back from the saved file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/image-steganography');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(64, 48) });
  await expect(page.getByText('64 × 48 pixels')).toBeVisible();
  await page.getByRole('textbox', { name: 'Message to hide' }).fill(MESSAGE);
  await page.getByRole('textbox', { name: 'Password (optional)' }).fill('bridge');
  await page.getByRole('button', { name: 'Hide message' }).click();

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(saved.name).toBe('photo-hidden.png');

  await page.getByRole('radio', { name: 'Hide a message' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Reveal a message' })).toBeChecked();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: saved.name, mimeType: 'image/png', buffer: saved.bytes });
  await page.getByRole('button', { name: 'Reveal message' }).click();
  await expect(page.getByRole('textbox', { name: 'Hidden message' })).toHaveValue(MESSAGE);
  watch.assertClean();
});

test('says so when an image holds no message', async ({ page }) => {
  await openTool(page, 'security/image-steganography');
  await page.getByRole('radio', { name: 'Hide a message' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Reveal a message' })).toBeChecked();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'plain.png', mimeType: 'image/png', buffer: makePng(32, 32) });
  await page.getByRole('button', { name: 'Reveal message' }).click();
  await expect(page.getByRole('main')).toContainText('No hidden message was found');
});
