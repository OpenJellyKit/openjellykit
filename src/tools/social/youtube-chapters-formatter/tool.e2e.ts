import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats the sample into chapters ready for YouTube', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/youtube-chapters-formatter');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  const output = page.getByRole('textbox', { name: 'Chapters for the description' });
  await expect(output).toHaveValue(/^0:00 Welcome and what we will build\n0:42 The parts you need/);
  await expect(page.getByText(/6 chapters, ready to paste/)).toBeVisible();
  watch.assertClean();
});
