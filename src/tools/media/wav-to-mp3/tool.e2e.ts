import { expect, makeWav, openTool, savedFile, test, watchPage } from '@e2e/support';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

test('turns a WAV into a compact 192 kbps MP3 without touching the options', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/wav-to-mp3');

  await expect(page.getByRole('radio', { name: 'Constant (CBR)' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Bitrate' })).toHaveValue('192');

  const wav = makeWav(1.5, 44_100);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'master.wav', mimeType: 'audio/wav', buffer: wav });
  await page.getByRole('button', { name: 'Convert to MP3' }).click();

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save master.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('master.mp3');
  expect(bytes.length).toBeLessThan(wav.length);

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(44_100);
  expect(stream!.bitrates).toEqual([192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    crcMatches: true,
    musicCrcMatches: true,
  });

  watch.assertClean();
});
