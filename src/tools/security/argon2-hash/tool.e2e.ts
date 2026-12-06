import { expect, openTool, test, watchPage } from '@e2e/support';

test('hashes in a worker and verifies a reference Argon2 hash', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/argon2-hash');
  const main = page.getByRole('main');
  await page.getByRole('textbox', { name: 'Password' }).fill('password');
  await expect(main).toContainText('Hashed with Argon2id using 64 MiB, 3 passes and 4 lanes.');
  await expect(main).toContainText(
    /\$argon2id\$v=19\$m=65536,t=3,p=4\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}/,
  );

  // The mode is a radio group: arrow keys move the selection.
  await page.getByRole('radio', { name: 'Hash', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Verify' })).toBeChecked();
  await page
    .getByRole('textbox', { name: 'Encoded hash to check against' })
    .fill('$argon2i$v=19$m=256,t=2,p=2$c29tZXNhbHQ$T/XOJ2mh1/TIpJHfCdQan76Q5esCFVoT5MAeIM1Oq2E');
  await expect(main).toContainText('The password matches this hash.');
  await page.getByRole('textbox', { name: 'Password' }).fill('passwore');
  await expect(main).toContainText('The password does not match this hash.');

  await page
    .getByRole('textbox', { name: 'Encoded hash to check against' })
    .fill('$argon2i$v=19$m=256,t=2,p=2$c29tZXNhbHQ$T/XOJ2mh1/TIpJHf');
  await expect(main).toContainText('The password does not match this hash.');
  await page
    .getByRole('textbox', { name: 'Encoded hash to check against' })
    .fill('$argon2i$m=256,t=2,p=2$c29tZXNhbHQ$T/XOJ2mh1/TIpJHf');
  await expect(main).toContainText('version 1.0');
  watch.assertClean();
});
