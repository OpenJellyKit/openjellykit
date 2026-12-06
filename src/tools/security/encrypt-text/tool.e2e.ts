import { expect, openTool, test, watchPage } from '@e2e/support';

test('encrypts a message and decrypts it again with the same password', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/encrypt-text');
  await page.getByRole('textbox', { name: 'Password' }).fill('correct horse ✓');
  await page.getByRole('textbox', { name: 'Message' }).fill('Grüße aus 東京 🗼');
  const result = page.getByRole('textbox', { name: 'Result' });
  await expect(result).toHaveValue(/^iUVOQw[A-Za-z0-9+/]+=*$/, { timeout: 15_000 });

  await page.getByRole('button', { name: 'Use output as input and reverse' }).click();
  await expect(page.getByRole('radio', { name: 'Decrypt' })).toBeChecked();
  await expect(result).toHaveValue('Grüße aus 東京 🗼', { timeout: 15_000 });
  await expect(page.getByText(/Decrypted and verified/)).toBeVisible();

  await page.getByRole('textbox', { name: 'Password' }).fill('correct horse');
  await expect(
    page.getByText('The password is wrong, or the encrypted data has been changed.'),
  ).toBeVisible({
    timeout: 15_000,
  });
  watch.assertClean();
});
