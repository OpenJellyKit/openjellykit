import { expect, openTool, test, watchPage } from '@e2e/support';

test('finds emails in pasted text and explains the pattern', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/regex-pattern-library');
  await page
    .getByRole('textbox', { name: 'Text to try' })
    .fill('Write to dana@example.org or ops@team.example.co.uk today.');
  await expect(page.getByText('2 matches.').first()).toBeVisible();
  await expect(page.getByText('What it does not check').first()).toBeVisible();
  watch.assertClean();
});
