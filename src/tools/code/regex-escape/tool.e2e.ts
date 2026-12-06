import { expect, openTool, test, watchPage } from '@e2e/support';

test('escapes text so it matches literally', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/regex-escape');
  await page.getByRole('textbox', { name: 'Text to match literally' }).fill('$4.99 (USD)?');
  await expect(page.getByRole('textbox', { name: 'Escaped' })).toHaveValue(
    String.raw`\$4\.99 \(USD\)\?`,
  );
  watch.assertClean();
});
