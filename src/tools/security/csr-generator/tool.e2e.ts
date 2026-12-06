import { expect, openTool, test, watchPage } from '@e2e/support';

test('creates a key and request, and signs again with the same key when a field changes', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'security/csr-generator');
  await expect(page.getByText('No request yet')).toBeVisible();

  await page.getByRole('combobox', { name: 'Key type' }).selectOption('ecdsa-p256');
  await page.getByRole('textbox', { name: 'Common name (CN)' }).fill('www.example.com');
  await page.getByRole('textbox', { name: 'Alternative names (SANs)' }).fill('bücher.example');
  await page.getByRole('button', { name: 'Create key and request' }).click();

  const request = page.getByRole('textbox', { name: 'Certificate signing request' });
  const privateKey = page.getByRole('textbox', { name: 'Private key' });
  await expect(request).toHaveValue(/^-----BEGIN CERTIFICATE REQUEST-----\n/);
  await expect(privateKey).toHaveValue(/^-----BEGIN PRIVATE KEY-----\n/);
  await expect(page.getByText('xn--bcher-kva.example')).toBeVisible();
  await expect(page.getByText('CN=www.example.com')).toBeVisible();

  const firstRequest = await request.inputValue();
  const firstKey = await privateKey.inputValue();
  await page.getByRole('textbox', { name: 'Organisation (O)' }).fill('Example Ltd');
  await expect(page.getByText('CN=www.example.com,O=Example Ltd')).toBeVisible();
  await expect(request).not.toHaveValue(firstRequest);
  await expect(privateKey).toHaveValue(firstKey);
  // The status must not call the key new once the request is signed again with it.
  await expect(page.getByText(/signs it again with the same key/)).toBeVisible();
  await expect(page.getByText(/signed with a new/)).toHaveCount(0);
  watch.assertClean();
});

test('explains a field it cannot write, and makes no key for it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/csr-generator');
  await page.getByRole('textbox', { name: 'Common name (CN)' }).fill('example.com');
  await page.getByRole('textbox', { name: 'Country (C)' }).fill('N');
  await page.getByRole('button', { name: 'Create key and request' }).click();
  // The page also holds the router's empty announcer, which has the alert role too.
  await expect(page.getByRole('alert').filter({ hasText: 'two-letter code' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Private key' })).toHaveCount(0);
  watch.assertClean();
});

test('makes an Ed25519 request, or says in words that this browser cannot', async ({
  page,
  browserName,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'security/csr-generator');
  await page.getByRole('combobox', { name: 'Key type' }).selectOption('ed25519');
  await page.getByRole('textbox', { name: 'Common name (CN)' }).fill('ed.example.com');
  await page.getByRole('button', { name: 'Create key and request' }).click();
  const request = page.getByRole('textbox', { name: 'Certificate signing request' });
  const refusal = page.getByRole('alert').filter({ hasText: 'cannot make Ed25519 keys' });
  await expect(request.or(refusal)).toBeVisible();
  const made = await request.isVisible();
  console.log(`ed25519 in ${browserName}: ${made ? 'request made' : 'refused in words'}`);
  if (made) await expect(request).toHaveValue(/^-----BEGIN CERTIFICATE REQUEST-----\n/);
  watch.assertClean();
});
