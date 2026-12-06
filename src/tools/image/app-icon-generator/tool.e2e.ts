import { unzipSync } from 'fflate';
import { expect, makePng, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

test('makes a zip of iOS and Android icons', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/app-icon-generator');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: makePng(256, 256) });
  await expect(page.getByText(/Smaller than 1024 px/)).toBeVisible();
  await page.getByRole('button', { name: 'Make app icons' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save logo-app-icons.zip', exact: true }).click(),
  );
  expect(file.name).toBe('logo-app-icons.zip');
  const entries = unzip(file.bytes);
  const names = Object.keys(entries);
  expect(names).toHaveLength(33);
  expect(names).toContain('ios/AppIcon.appiconset/icon-1024.png');
  expect(names).toContain('android/res/mipmap-xxxhdpi/ic_launcher_foreground.png');
  expect(JSON.parse(entries['ios/AppIcon.appiconset/Contents.json'] ?? '{}').images).toHaveLength(
    18,
  );
  // PNG colour type (byte 25): no alpha channel on square opaque icons, which the App Store
  // requires; the round Android icon keeps its transparent corners.
  const raw = unzipSync(file.bytes);
  expect(raw['ios/AppIcon.appiconset/icon-1024.png']?.[25]).toBe(2);
  expect(raw['android/res/mipmap-xxxhdpi/ic_launcher.png']?.[25]).toBe(2);
  expect(raw['android/res/mipmap-xxxhdpi/ic_launcher_round.png']?.[25]).toBe(6);
  watch.assertClean();
});
