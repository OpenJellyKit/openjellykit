import { expect, openTool, stallAudioClock, test, watchPage } from '@e2e/support';

test('translates both ways and offers playback', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/morse-code-translator');
  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeDisabled();
  await page.getByRole('textbox', { name: 'Input' }).fill('SOS');
  await expect(page.getByRole('textbox', { name: 'Translation' })).toHaveValue('... --- ...');
  await expect(play).toBeEnabled();
  await expect(page.getByText('About 0:02 at 20 words per minute.')).toBeVisible();

  await page.getByText('Morse to text', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Input' }).fill('.... .. / - .... . .-. .');
  await expect(page.getByRole('textbox', { name: 'Translation' })).toHaveValue('HI THERE');
  watch.assertClean();
});

test('says when the device gives no audio output, and ends when the Morse would have', async ({
  page,
}) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'text/morse-code-translator');
  await page.getByRole('textbox', { name: 'Input' }).fill('SOS');
  await expect(page.getByRole('textbox', { name: 'Translation' })).toHaveValue('... --- ...');
  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled();
  await play.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  const status = page.getByRole('status').filter({ hasText: 'this device is not giving' });
  await expect(status).toHaveText(
    'No sound: this device is not giving the browser an audio output.',
  );
  // SOS at 20 words per minute lasts about 2 s; playback then ends by real time.
  await expect(status).toHaveText(
    'Ended without sound: this device is not giving the browser an audio output.',
    { timeout: 10_000 },
  );
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  watch.assertClean();
});
