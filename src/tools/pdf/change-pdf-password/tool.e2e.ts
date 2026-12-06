import type { Page } from '@playwright/test';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

async function addFile(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer });
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const mode = (page: Page) => page.getByRole('combobox', { name: 'What to do' });

async function download(page: Page) {
  const button = page.getByRole('button', { name: 'Download', exact: true });
  await expect(button).toBeVisible({ timeout: 60_000 });
  return savedFile(page, () => button.click());
}

test('changes a password, keeping the restrictions it reads with the old one', async ({ page }) => {
  test.setTimeout(240_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/change-pdf-password');
  await addFile(page, 'ledger.pdf', await makePdf(2));
  await expect(page.getByText('This PDF has no password to change.')).toBeVisible({
    timeout: 60_000,
  });

  // Make a protected file with restrictions first, on the same page.
  await mode(page).selectOption('protect');
  await page.getByLabel('Also restrict printing, copying and changes').check();
  await page.getByRole('combobox', { name: 'Printing' }).selectOption('none');
  await field(page, 'Open password').fill('old one');
  await field(page, 'Type it again').fill('old one');
  await field(page, 'Owner password').fill('boss key');
  await field(page, 'Type the owner password again').fill('boss key');
  await page.getByRole('button', { name: 'Add password' }).click();
  const locked = await download(page);

  await addFile(page, locked.name, locked.bytes);
  await expect(page.getByText('It needs a password to open.')).toBeVisible({ timeout: 60_000 });
  await mode(page).selectOption('change');
  await field(page, 'Current password').fill('old one');
  await page.getByRole('button', { name: 'Open with this password' }).click();
  await expect(page.locator('dd', { hasText: /^Not allowed$/ }).first()).toBeVisible({
    timeout: 60_000,
  });
  await field(page, 'New open password').fill('new one');
  await field(page, 'Type it again').fill('new one');
  await field(page, 'Owner password').fill('boss key 2');
  await field(page, 'Type the owner password again').fill('boss key 2');
  await page.getByRole('button', { name: 'Change password' }).click();
  const changed = await download(page);
  expect(changed.name).toBe('ledger-password-changed.pdf');

  await addFile(page, changed.name, changed.bytes);
  await expect(page.getByText('It needs a password to open.')).toBeVisible({ timeout: 60_000 });
  await mode(page).selectOption('unlock');
  await field(page, 'Password').fill('old one');
  await page.getByRole('button', { name: 'Remove password' }).click();
  await expect(page.getByText('That password does not open this PDF.')).toBeVisible({
    timeout: 60_000,
  });
  await field(page, 'Password').fill('new one');
  await page.getByRole('button', { name: 'Remove password' }).click();
  const unlocked = await download(page);
  expect(unlocked.name).toBe('ledger-unlocked.pdf');
  watch.assertClean();
});
