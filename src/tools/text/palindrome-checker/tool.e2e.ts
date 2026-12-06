import { expect, openTool, test, watchPage } from '@e2e/support';

test('gives a verdict and the first difference', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/palindrome-checker');
  const input = page.getByRole('textbox', { name: 'Text to check' });
  await input.fill('Was it a car or a cat I saw?');
  await expect(page.getByText('Yes, it is a palindrome.')).toBeVisible();
  await input.fill('Racecars are fast');
  await expect(page.getByText('No, it is not a palindrome.')).toBeVisible();
  await expect(page.getByText('Racecar', { exact: true })).toBeVisible();
  watch.assertClean();
});
