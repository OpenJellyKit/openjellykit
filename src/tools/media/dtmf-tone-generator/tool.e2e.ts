import { expect, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('lists the keys and saves the tones as a WAV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/dtmf-tone-generator');
  const number = page.getByRole('textbox', { name: 'Number to dial' });
  await number.fill('5#');
  await expect(page.getByText('2 keys, 0.4 seconds')).toBeVisible();
  await expect(page.getByRole('cell', { name: '1477 Hz' })).toBeVisible();

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download WAV' }).click(),
  );
  expect(name).toBe('dtmf-5hash.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(0.4, 3);

  await number.fill('12?');
  await expect(page.getByText('These characters cannot be dialled: ?')).toBeVisible();
  watch.assertClean();
});
