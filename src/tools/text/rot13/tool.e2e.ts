import { expect, openTool, test, watchPage } from '@e2e/support';

test('applies ROT13 by default', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/rot13');
  await page.getByRole('textbox', { name: 'Text' }).fill('Hello, World!');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('Uryyb, Jbeyq!');
  watch.assertClean();
});
