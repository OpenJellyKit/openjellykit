import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('frames a sample, then the chosen screenshot, and saves a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/browser-mockup');
  await expect(
    page.getByRole('img', { name: 'Screenshot in a browser window at example.com' }),
  ).toBeVisible();
  await expect(page.getByText('1612 × 1147 px').first()).toBeVisible();

  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByText('shot.png')).toBeVisible();
  await expect(page.getByText('448 × 368 px').first()).toBeVisible();

  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.png/ }).click(),
  );
  expect(file.name).toBe('browser-mockup.png');
  expect(pngSize(file.bytes)).toEqual({ width: 448, height: 368 });
  watch.assertClean();
});

test('the frame presets open on their own frame', async ({ page }) => {
  const watch = watchPage(page);
  const routes = [
    ['image/mac-window-frame', 'Screenshot in a Mac-style window'],
    ['image/windows-window-frame', 'Screenshot in a Windows-style window'],
    ['image/phone-mockup', 'Screenshot on a phone'],
    ['image/laptop-mockup', 'Screenshot on a laptop'],
  ] as const;
  for (const [route, alt] of routes) {
    await openTool(page, route);
    await expect(page.getByRole('img', { name: alt, exact: true })).toBeVisible();
  }
  watch.assertClean();
});
