import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('makes a dark copy with the original page sizes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/invert-pdf-colors');
  await page.getByRole('combobox', { name: 'Resolution' }).selectOption('100');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(2, 300),
  });
  await page.getByRole('button', { name: 'Make dark version' }).click();
  const download = page.getByRole('button', { name: 'Save notes-dark.pdf', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const document = await PDFDocument.load(saved.bytes);
  expect(document.getPages().map((p) => p.getWidth())).toEqual([300, 310]);
  watch.assertClean();
});

test('refuses the same color for background and text, in words', async ({ page }) => {
  await openTool(page, 'pdf/invert-pdf-colors');
  await page.getByRole('combobox', { name: 'Style' }).selectOption('custom');
  await page.getByRole('textbox', { name: 'Background color', exact: true }).fill('#222222');
  await page.getByRole('textbox', { name: 'Text color', exact: true }).fill('#222222');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(1, 300),
  });
  await page.getByRole('button', { name: 'Make dark version' }).click();
  await expect(page.getByText('Choose a background and a text color that differ.')).toBeVisible();
});
