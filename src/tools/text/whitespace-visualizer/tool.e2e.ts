import { expect, openTool, test, watchPage } from '@e2e/support';

test('marks hidden characters and offers a cleaned copy', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/whitespace-visualizer');
  await page.getByRole('textbox', { name: 'Text to examine' }).fill('a\u00a0b\u200bc');
  await expect(page.getByText('2 hidden or unusual characters found.').first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Zero-width space' })).toBeVisible();
  await expect(page.getByText('‹ZWSP›').first()).toBeVisible();
  await expect(page.getByText('Cleaned text', { exact: true })).toBeVisible();
  watch.assertClean();
});
