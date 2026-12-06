import { expect, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('lifts a pen stroke off paper into a trimmed transparent PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/signature-extractor');
  // A 300 × 200 sheet of slightly shaded paper with a 200 × 8 dark stroke at (50, 96).
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const context = canvas.getContext('2d')!;
    const paper = context.createLinearGradient(0, 0, 300, 0);
    paper.addColorStop(0, '#f4f2ec');
    paper.addColorStop(1, '#c8c4bc');
    context.fillStyle = paper;
    context.fillRect(0, 0, 300, 200);
    context.fillStyle = '#14204a';
    context.fillRect(50, 96, 200, 8);
    return canvas.toDataURL('image/png');
  });
  const buffer = Buffer.from(dataUrl.split(',')[1]!, 'base64');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'signature-photo.png', mimeType: 'image/png', buffer });
  await expect(page.getByText('300 × 200 px')).toBeVisible();
  await page.getByRole('button', { name: 'Extract signature' }).click();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save signature-photo-signature.png', exact: true }).click(),
  );
  // Trimmed to the stroke plus the default 16 px of padding on each side.
  expect(pngSize(file.bytes)).toEqual({ width: 232, height: 40 });
  watch.assertClean();
});
