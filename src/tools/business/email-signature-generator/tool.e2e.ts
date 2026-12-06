import { expect, openTool, test, watchPage } from '@e2e/support';

test('previews the signature and writes escaped HTML', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/email-signature-generator');
  await page.getByRole('textbox', { name: 'Full name' }).fill('Zoë <Test>');
  const preview = page.getByRole('group', {
    name: 'Preview of the email signature for Zoë <Test>',
  });
  await expect(preview.getByText('Zoë <Test>')).toBeVisible();
  await expect(page.getByText('Zoë &lt;Test&gt;').first()).toBeAttached();
  watch.assertClean();
});
