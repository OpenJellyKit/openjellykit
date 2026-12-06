import { expect, makeWav, openTool, test, watchPage } from '@e2e/support';

test('says in words that a mono file has no centre to remove', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/vocal-remover');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
  await page.getByRole('button', { name: 'Remove vocals' }).click();
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
    'This file has only one channel.',
  );
  watch.assertClean();
});
