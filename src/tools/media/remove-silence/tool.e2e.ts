import { expect, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

const RATE = 8000;

/** A 16-bit mono WAV: 0.5 s silence, 1 s tone, 2 s silence, 1 s tone, 0.5 s silence. */
function talkWav(): Buffer {
  const parts: [number, number][] = [
    [0.5, 0],
    [1, 12_000],
    [2, 0],
    [1, 12_000],
    [0.5, 0],
  ];
  const samples = parts.reduce((sum, [seconds]) => sum + seconds * RATE, 0);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(samples * 2, 40);
  let offset = 44;
  for (const [seconds, amplitude] of parts) {
    for (let i = 0; i < seconds * RATE; i += 1) {
      wav.writeInt16LE(Math.round(amplitude * Math.sin((2 * Math.PI * 300 * i) / RATE)), offset);
      offset += 2;
    }
  }
  return wav;
}

test('trims the edges and shortens the pause', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/remove-silence');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'talk.wav', mimeType: 'audio/wav', buffer: talkWav() });
  await page.getByRole('button', { name: 'Remove silence' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save talk-no-silence.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('talk-no-silence.wav');
  // 1 s + the 0.25 s kept of the pause + 1 s.
  expect(wavSeconds(bytes)).toBeCloseTo(2.25, 3);
  watch.assertClean();
});
