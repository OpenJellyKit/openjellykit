import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('picks from the sample with the keyboard and by pointer', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-color-picker');
  await page.getByRole('button', { name: 'Use a sample picture' }).click();
  const picture = page.getByRole('application');
  await picture.focus();
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('status').filter({ hasText: /^#[0-9a-f]{6} at 240, 150$/ }),
  ).toBeVisible();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.getByRole('status').filter({ hasText: 'at 230, 150' })).toBeVisible();
  const box = await picture.boundingBox();
  if (!box) throw new Error('The picture is not on screen.');
  await page.mouse.click(box.x + 1, box.y + 1);
  await expect(page.getByRole('status').filter({ hasText: /at [0-9], [0-9]$/ })).toBeVisible();
  watch.assertClean();
});

test('reads the colour of an uploaded picture', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-color-picker');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(30, 20) });
  await expect(page.getByText('photo.png · 30 × 20 px')).toBeVisible();
  await page.getByRole('application').focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('status').filter({ hasText: /^#[0-9a-f]{6,8} at 15, 10$/ }),
  ).toBeVisible();
  watch.assertClean();
});
