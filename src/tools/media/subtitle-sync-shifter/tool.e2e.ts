import { expect, openTool, test, watchPage } from '@e2e/support';

test('shifts WebVTT later and keeps its settings', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/subtitle-sync-shifter');
  await page
    .getByRole('textbox', { name: 'Subtitles' })
    .fill('WEBVTT\n\n00:00:01.000 --> 00:00:02.000 line:85%\nÉté 🌞\n');
  await page.getByRole('textbox', { name: 'Shift by' }).fill('1.5');
  const result = page.getByRole('textbox', { name: 'Retimed' });
  await expect(result).toHaveValue('WEBVTT\n\n00:00:02.500 --> 00:00:03.500 line:85%\nÉté 🌞\n');
  await expect(page.getByText('Moved 1 cue 1.5 s later.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Shift by' }).fill('soon');
  await expect(page.getByText('“soon” is not a time.', { exact: false })).toBeVisible();
  watch.assertClean();
});
