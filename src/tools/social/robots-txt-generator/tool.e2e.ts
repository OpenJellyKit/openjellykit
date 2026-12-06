import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes the sample file and tests an address against it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/robots-txt-generator');
  const file = page.locator('pre[aria-label="robots.txt"]');
  await expect(file).toContainText('Disallow: /admin/');
  await expect(page.getByRole('status').filter({ hasText: 'Disallow: /admin/' })).toContainText(
    'Blocked',
  );
  await page.getByLabel('Address or path').fill('/admin/help/faq');
  await expect(page.getByRole('status').filter({ hasText: 'Allow: /admin/help/' })).toContainText(
    'Allowed',
  );
  await page.getByRole('button', { name: 'Block everything' }).click();
  await expect(file).toContainText('User-agent: *\nDisallow: /');
  watch.assertClean();
});
