import { expect, openTool, test, watchPage } from '@e2e/support';

const NAMES = 'user profile settings\nparseHTTPResponse\n\nMAX_RETRY_COUNT';

test('converts a list to dot.case and path/case, one name a line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/case-converter');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill(NAMES);
  const converted = page.getByRole('textbox', { name: 'Converted' });
  await page.getByLabel('Convert to', { exact: true }).selectOption('dot');
  await expect(converted).toHaveValue(
    'user.profile.settings\nparse.http.response\n\nmax.retry.count',
  );
  await page.getByLabel('Convert to', { exact: true }).selectOption('path');
  await expect(converted).toHaveValue(
    'user/profile/settings\nparse/http/response\n\nmax/retry/count',
  );
  watch.assertClean();
});

test('the dot case and path case pages open on their own style', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/dot-case');
  await expect(page.getByLabel('Convert to', { exact: true })).toHaveValue('dot');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('checkoutButtonLabel');
  await expect(page.getByRole('textbox', { name: 'Converted' })).toHaveValue(
    'checkout.button.label',
  );

  await openTool(page, 'text/path-case');
  await expect(page.getByLabel('Convert to', { exact: true })).toHaveValue('path');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Account Billing History');
  await expect(page.getByRole('textbox', { name: 'Converted' })).toHaveValue(
    'account/billing/history',
  );
  watch.assertClean();
});
