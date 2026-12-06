import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('starts in Markdown and writes headings as bookmarks', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/markdown-to-pdf');
  await page.getByRole('button', { name: 'Load a sample' }).click();
  await expect(page.getByRole('textbox', { name: 'Text to turn into a PDF' })).toHaveValue(
    /^# Quarterly update/,
  );
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^1 page, / })).toBeVisible({
    timeout: 30_000,
  });

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.pdf, / }).click(),
  );
  expect(saved.name).toBe('markdown.pdf');
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getTitle()).toBe('Quarterly update');
  expect(pdf.catalog.lookup(PDFName.of('Outlines'))).toBeInstanceOf(PDFDict);
  watch.assertClean();
});
