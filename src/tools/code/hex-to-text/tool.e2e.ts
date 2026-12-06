import { expect, openTool, test, watchPage } from '@e2e/support';

test('decodes hex to text by default', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/hex-to-text');
  await page.getByRole('textbox', { name: 'Input' }).fill('48 69 20 f0 9f 91 8b');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('Hi 👋');
  watch.assertClean();
});
