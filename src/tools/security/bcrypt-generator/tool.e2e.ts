import { expect, openTool, test, watchPage } from '@e2e/support';

test('hashes in a worker and verifies a hash from another implementation', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/bcrypt-generator');
  await page.getByRole('textbox', { name: 'Password' }).fill('abc');
  await expect(page.getByRole('main')).toContainText('Hashed with bcrypt at cost 10.');
  await expect(page.getByRole('main')).toContainText(/\$2[ab]\$10\$[./A-Za-z0-9]{53}/);

  // The mode is a radio group: arrow keys move the selection.
  await page.getByRole('radio', { name: 'Hash', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Verify' })).toBeChecked();
  await page
    .getByRole('textbox', { name: 'Hash to check against' })
    .fill('$2y$04$9.KsKSYAmHDJ0gYAfXELjuBGDRDQE4v.wVQT7I9SPPlOt/ETx0TI.');
  await expect(page.getByRole('main')).toContainText('The password matches this hash.');
  await page.getByRole('textbox', { name: 'Password' }).fill('abd');
  await expect(page.getByRole('main')).toContainText('The password does not match this hash.');
  watch.assertClean();
});
