import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens on phone numbers and writes them in E.164', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/extract-phone-numbers');
  await expect(page.getByRole('combobox', { name: 'Find' })).toHaveValue('phones');
  await page
    .getByRole('textbox', { name: 'Text to search' })
    .fill('Sales 020 7946 0321 or 0044 20 7946 0321, ref 2024-11-30, mail sales@example.com');
  await expect(page.getByRole('textbox', { name: 'Phone numbers' })).toHaveValue(
    '020 7946 0321\n0044 20 7946 0321',
  );
  await page.getByRole('group', { name: 'Write as' }).getByText('E.164', { exact: true }).click();
  await expect(page.getByText('enter a country calling code to convert it')).toBeVisible();
  await page.getByRole('textbox', { name: 'Country calling code' }).fill('44');
  await expect(page.getByRole('textbox', { name: 'Phone numbers' })).toHaveValue('+442079460321');
  await expect(page.getByText('1 phone number found.')).toBeVisible();
  watch.assertClean();
});
