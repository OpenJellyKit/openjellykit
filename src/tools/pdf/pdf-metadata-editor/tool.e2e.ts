import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('shows the properties, edits the title and saves a copy', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-metadata-editor');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) });
  await expect(page.getByText('plan.pdf, 3 pages')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Producer' })).toHaveValue(/pdf-lib/);

  await page.getByRole('textbox', { name: 'Title' }).fill('Étage 二 🎉');
  await page.getByRole('textbox', { name: 'Created' }).fill('31/12/2024');
  await expect(page.getByText('is not a date this tool can read')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make edited copy' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Created' }).fill('2024-12-31 09:30 +02:00');
  await page.getByRole('button', { name: 'Make edited copy' }).click();

  const download = page.getByRole('button', { name: /^Save .+\.pdf, / });
  await expect(download).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('plan-edited.pdf');
  const document = await PDFDocument.load(saved.bytes, { updateMetadata: false });
  expect(document.getTitle()).toBe('Étage 二 🎉');
  expect(document.getCreationDate()?.toISOString()).toBe('2024-12-31T07:30:00.000Z');
  expect(document.getPageCount()).toBe(3);
  watch.assertClean();
});
