import { expect, openTool, test, watchPage } from '@e2e/support';

test('plays, edits steps and saves a WAV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/drum-machine');
  const status = page.getByRole('status').filter({ hasText: /Press Play|Playing|Stopped|ready/ });

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(status).toHaveText('Playing at 110 BPM.');

  const step = page.getByRole('button', { name: 'Clap, step 5' });
  await expect(step).toHaveAttribute('aria-pressed', 'false');
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(status).toHaveText('Stopped.');

  await page.getByRole('button', { name: 'Make WAV file' }).click();
  await expect(status).toHaveText(/drums-110bpm-4bars\.wav is ready: 0:0\d long/, {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Download drums-110bpm-4bars.wav' })).toBeVisible();
  watch.assertClean();
});

test('refuses to save an empty pattern', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/drum-machine');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('button', { name: 'Make WAV file' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The pattern is empty' })).toBeVisible();
  watch.assertClean();
});
