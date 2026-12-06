import { expect, openTool, test, watchPage } from '@e2e/support';

test('checks a VAT number offline', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/vat-number-validator');
  await page.getByRole('textbox', { name: 'VAT number' }).fill('ATU 1358 5627');
  await expect(
    page
      .getByText('A well-formed Austria VAT number: the format and check digit are right.')
      .first(),
  ).toBeVisible();
  watch.assertClean();
});
