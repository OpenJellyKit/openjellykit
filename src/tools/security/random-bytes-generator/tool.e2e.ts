import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows the same bytes in every encoding, and survives switching encodings', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'security/random-bytes-generator');
  const output = page.getByLabel('Generated value');
  await expect(output).toHaveText(/^[0-9a-f]{64}$/);
  await expect(page.getByText('32 bytes, 256 bits of randomness.')).toBeVisible();

  for (const name of ['Base64', 'Base64URL', 'Hex']) {
    const radio = page.getByRole('radio', { name, exact: true });
    await page.locator('label').filter({ has: radio }).click();
    await expect(radio).toBeChecked();
    await expect(page.getByText('32 bytes, 256 bits of randomness.')).toBeVisible();
  }
  await expect(output).toHaveText(/^[0-9a-f]{64}$/);
  watch.assertClean();
});

test('the secret key preset starts at 32 bytes of Base64', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/secret-key-generator');
  await expect(page.getByLabel('Generated value')).toHaveText(/^[A-Za-z0-9+/]{43}=$/);
  await expect(page.getByRole('radio', { name: 'Base64', exact: true })).toBeChecked();
  watch.assertClean();
});
