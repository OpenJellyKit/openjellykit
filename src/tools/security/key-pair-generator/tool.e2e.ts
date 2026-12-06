import type { Page } from '@playwright/test';
import { expect, openTool, test, watchPage } from '@e2e/support';

/** The segmented control's radios are visually hidden; its label is what a person taps. */
async function chooseFormat(page: Page, name: string) {
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name }) })
    .click();
  await expect(page.getByRole('radio', { name })).toBeChecked();
}

test('makes an ECDSA pair as PEM by default, and a fresh one on request', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/key-pair-generator');
  const publicKey = page.getByRole('textbox', { name: 'Public key' });
  const privateKey = page.getByRole('textbox', { name: 'Private key' });
  await expect(publicKey).toHaveValue(/^-----BEGIN PUBLIC KEY-----\n/);
  await expect(privateKey).toHaveValue(/^-----BEGIN PRIVATE KEY-----\n/);
  const first = await privateKey.inputValue();
  await page.getByRole('button', { name: 'New key pair' }).click();
  await expect(privateKey).not.toHaveValue(first);
  await expect(privateKey).toHaveValue(/^-----BEGIN PRIVATE KEY-----\n/);
  watch.assertClean();
});

test('the SSH preset writes an OpenSSH pair with the comment, or explains a missing Ed25519', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'security/ssh-key-generator');
  await page.getByRole('textbox', { name: 'Comment' }).fill('me@laptop');
  const publicKey = page.getByRole('textbox', { name: 'Public key' });
  const unsupported = page.getByText('This browser cannot create Ed25519 keys yet.', {
    exact: false,
  });
  await expect(publicKey.or(unsupported)).toBeVisible();
  if (await publicKey.isVisible()) {
    await expect(publicKey).toHaveValue(/^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5\S+ me@laptop\n$/);
    await expect(page.getByRole('textbox', { name: 'Private key' })).toHaveValue(
      /^-----BEGIN OPENSSH PRIVATE KEY-----\n/,
    );
    await expect(page.getByText(/Fingerprint: SHA256:/)).toBeVisible();
  }
  watch.assertClean();
});

test('RSA keys convert to OpenSSH and JWK', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/rsa-key-generator');
  const publicKey = page.getByRole('textbox', { name: 'Public key' });
  await expect(publicKey).toHaveValue(/^-----BEGIN PUBLIC KEY-----\n/, { timeout: 20_000 });
  await chooseFormat(page, 'OpenSSH');
  await expect(publicKey).toHaveValue(/^ssh-rsa AAAAB3NzaC1yc2E/);
  await chooseFormat(page, 'JWK');
  await expect(publicKey).toHaveValue(/"kty": "RSA"/);
  watch.assertClean();
});
