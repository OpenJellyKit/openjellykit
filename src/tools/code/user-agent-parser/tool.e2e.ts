import { expect, openTool, test, watchPage } from '@e2e/support';

test('parses this browser’s own user-agent string', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/user-agent-parser');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  await expect(page.getByText(/ · (Desktop|Mobile phone|Tablet)$/).first()).toBeVisible();
  watch.assertClean();
});
