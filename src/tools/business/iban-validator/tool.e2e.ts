import { expect, openTool, test, watchPage } from '@e2e/support';

test('checks an IBAN and shows its bank code', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/iban-validator');
  await page.getByRole('textbox', { name: 'IBAN' }).fill('de89 3704 0044 0532 0130 00');
  await expect(page.getByText('This is a well-formed Germany IBAN.').first()).toBeVisible();
  await expect(page.getByText('37040044').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'IBAN' }).fill('DE89 3704 0044 0532 0130 01');
  await expect(page.getByText(/^Not valid: the check digits/).first()).toBeVisible();
  watch.assertClean();
});
