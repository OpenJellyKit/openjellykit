import type { Page } from '@playwright/test';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

async function addFile(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer });
}

test('restricts a file that still opens, then reads its restrictions back', async ({ page }) => {
  test.setTimeout(180_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/restrict-pdf-permissions');
  await addFile(page, 'handout.pdf', await makePdf(1));
  await expect(page.getByText('None: it opens without a password')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('combobox', { name: 'What to do' })).toHaveValue('restrict');
  await expect(page.getByRole('combobox', { name: 'Printing' })).toHaveValue('none');
  await expect(page.getByLabel('Open password', { exact: true })).toHaveCount(0);
  await expect(page.getByText('They deter casual printing and copying.')).toBeVisible();

  await page.getByRole('combobox', { name: 'Printing' }).selectOption('low');
  await page.getByLabel('Owner password', { exact: true }).fill('lift these');
  await page.getByLabel('Type the owner password again', { exact: true }).fill('lift these');
  await page.getByRole('button', { name: 'Apply restrictions' }).click();
  const button = page.getByRole('button', { name: 'Download', exact: true });
  await expect(button).toBeVisible({ timeout: 60_000 });
  const restricted = await savedFile(page, () => button.click());
  expect(restricted.name).toBe('handout-restricted.pdf');

  await addFile(page, restricted.name, restricted.bytes);
  await expect(page.getByText('It opens without a password, but it has restrictions.')).toBeVisible(
    { timeout: 60_000 },
  );
  await expect(page.locator('dd', { hasText: /^AES-256$/ })).toBeVisible();
  await expect(page.locator('dd', { hasText: /^Low resolution only$/ })).toBeVisible();
  await expect(page.locator('dd', { hasText: /^None$/ })).toBeVisible();
  watch.assertClean();
});
