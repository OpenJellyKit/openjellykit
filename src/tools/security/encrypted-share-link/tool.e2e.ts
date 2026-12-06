import { expect, openTool, test, toolReady, watchPage } from '@e2e/support';

test('a link made here opens the note in a fresh page', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/encrypted-share-link');
  const note = 'Door code: 4417 ☕';
  await page.getByRole('textbox', { name: 'Note to share' }).fill(note);
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = await page.getByRole('textbox', { name: 'Encrypted link' }).inputValue();
  expect(link).toMatch(/\/security\/encrypted-share-link\/#k1\.[\w-]{43}\.[\w-]+$/);

  await page.goto('about:blank');
  await page.goto(link);
  await toolReady(page);
  await page.getByRole('button', { name: 'Show note' }).click();
  await expect(page.getByRole('textbox', { name: 'Decrypted note' })).toHaveValue(note);
  watch.assertClean();
});

test('a password-protected link needs the password', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/encrypted-share-link');
  await page.getByRole('textbox', { name: 'Note to share' }).fill('vault kit');
  await page.getByText('Also require a password').click();
  await page.getByLabel('Password', { exact: true }).fill('blue-harbour');
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = await page.getByRole('textbox', { name: 'Encrypted link' }).inputValue();
  expect(link).toContain('#p1.');

  await page.goto('about:blank');
  await page.goto(link);
  await toolReady(page);
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Show note' }).click();
  await expect(page.getByText('The password is wrong', { exact: false })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('blue-harbour');
  await page.getByRole('button', { name: 'Show note' }).click();
  await expect(page.getByRole('textbox', { name: 'Decrypted note' })).toHaveValue('vault kit');
  watch.assertClean();
});
