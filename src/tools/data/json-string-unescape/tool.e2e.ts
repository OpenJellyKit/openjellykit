import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens in the unescape direction', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/json-string-unescape');
  await page.getByRole('textbox', { name: 'Input' }).fill('"caf\\u00e9 \\"ok\\""');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('café "ok"');
  watch.assertClean();
});
