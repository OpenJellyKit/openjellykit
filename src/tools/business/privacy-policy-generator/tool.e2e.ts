import { expect, openTool, test, watchPage } from '@e2e/support';

test('fills the policy with the business name', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/privacy-policy-generator');
  await page.getByRole('textbox', { name: 'Business or site name' }).fill('Café Zoë');
  const policy = page.getByRole('article', { name: 'Privacy policy for Café Zoë' });
  await expect(policy.getByText(/This policy explains how Café Zoë/)).toBeVisible();
  watch.assertClean();
});
