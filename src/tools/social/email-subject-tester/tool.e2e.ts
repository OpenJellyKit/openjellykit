import { expect, openTool, test, watchPage } from '@e2e/support';

test('checks a subject line and compares several', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/email-subject-tester');
  const input = page.getByRole('textbox', { name: 'Subject lines' });
  await input.fill('Your weekly digest is ready');
  await expect(page.getByText('Nothing to change: this subject reads well.')).toBeVisible();
  await input.fill('LAST CHANCE!!! act now\nYour weekly digest is ready');
  await expect(page.getByText('2 subject lines compared.')).toBeVisible();
  watch.assertClean();
});
