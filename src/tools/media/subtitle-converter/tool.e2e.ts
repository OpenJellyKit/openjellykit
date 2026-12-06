import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts SubRip to WebVTT, then ASS, and explains input it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/subtitle-converter');
  const input = page.getByRole('textbox', { name: 'Subtitles' });
  const result = page.getByRole('textbox', { name: 'Converted' });
  await input.fill('1\n00:00:01,200 --> 00:00:03,900\nÇa va? <i>Très</i> bien.\n');
  await expect(result).toHaveValue(
    'WEBVTT\n\n00:00:01.200 --> 00:00:03.900\nÇa va? <i>Très</i> bien.\n',
  );
  await expect(page.getByText('Converted 1 cue from SubRip (SRT) to WebVTT.')).toBeVisible();

  await page.getByRole('combobox', { name: 'Convert to' }).selectOption('ass');
  await expect(result).toHaveValue(
    /Dialogue: 0,0:00:01\.20,0:00:03\.90,Default,,0,0,0,,Ça va\? \{\\i1\}Très\{\\i0\} bien\./,
  );

  await input.fill('no timings here');
  await expect(page.getByText('This does not look like SubRip (SRT)')).toBeVisible();
  watch.assertClean();
});
