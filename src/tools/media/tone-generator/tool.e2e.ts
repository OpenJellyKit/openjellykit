import {
  expect,
  openTool,
  savedFile,
  stallAudioClock,
  test,
  watchPage,
  wavSeconds,
} from '@e2e/support';

test('describes the tone and saves it as a WAV of the chosen length', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/tone-generator');
  await expect(page.getByText('Sine at 440 Hz, 5 seconds')).toBeVisible();
  await expect(page.getByText('A4', { exact: true })).toBeVisible();

  await page.getByRole('textbox', { name: 'Length' }).fill('0.5');
  await expect(page.getByText('Sine at 440 Hz, 0.5 seconds')).toBeVisible();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download WAV' }).click(),
  );
  expect(name).toBe('tone-440hz-sine.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(0.5, 3);

  await page.getByRole('textbox', { name: 'Frequency' }).fill('30000');
  await expect(page.getByText(/30,000 Hz is too high/)).toBeVisible();
  watch.assertClean();
});

test('opens as a sweep on the sweep route', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/frequency-sweep');
  await expect(page.getByText('Sine sweep from 20 to 20,000 Hz, 20 seconds')).toBeVisible();
  watch.assertClean();
});

test('opens as a binaural beat on the binaural route', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/binaural-beats');
  await expect(page.getByText('10 Hz binaural beat on a 200 Hz tone, 300 seconds')).toBeVisible();
  await expect(page.getByText('195 Hz')).toBeVisible();
  watch.assertClean();
});

test('says when the device gives no audio output, and ends when the tone would have', async ({
  page,
}) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/tone-generator');
  await page.getByRole('textbox', { name: 'Length' }).fill('2');
  const play = page.getByRole('button', { name: 'Play' });
  await play.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'No sound' })).toHaveText(
    'No sound: this device is not giving the browser an audio output. Playback ends when the sound would have.',
  );
  await expect(page.getByRole('button', { name: 'Play' })).toHaveAttribute(
    'aria-pressed',
    'false',
    { timeout: 10_000 },
  );
  await expect(page.getByRole('status').filter({ hasText: 'No sound' })).toHaveCount(0);
  watch.assertClean();
});
