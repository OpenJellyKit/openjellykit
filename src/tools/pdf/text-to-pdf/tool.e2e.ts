import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('makes a PDF from the sample text, with a preview of page 1', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/text-to-pdf');
  await page.getByRole('button', { name: 'Load a sample' }).click();
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^1 page, / })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('img', { name: 'Preview of page 1 of 1' })).toBeVisible();

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save text\.pdf, / }).click(),
  );
  expect(pdf.name).toBe('text.pdf');
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(1);
  watch.assertClean();
});

test('names the characters no font can write', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/text-to-pdf');
  await page.getByRole('textbox', { name: 'Text to turn into a PDF' }).fill('Hello 你好');
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(
    page.getByText('The PDF cannot contain these characters with the fonts available: 你 好'),
  ).toBeVisible({ timeout: 30_000 });
  watch.assertClean();
});
