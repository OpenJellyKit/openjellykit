import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('converts the sample presentation, reports and previews it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pptx-to-pdf');
  await page.getByRole('button', { name: 'Try a sample presentation' }).click();
  await expect(page.getByText('sample-presentation.pptx')).toBeVisible();
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  const download = page.getByRole('button', { name: 'Download PDF' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('3 slides converted: 3 pages')).toBeVisible();
  await expect(page.getByText(/Nothing on these slides was left out/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Preview of page 1 of 3' })).toBeVisible();
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(3);
  expect(pdf.getTitle()).toBe('Quarterly update');
  watch.assertClean();
});

test('names a file that is not a presentation', async ({ page }) => {
  await openTool(page, 'pdf/pptx-to-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('not a zip'),
  });
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  await expect(page.getByText(/is not a PowerPoint presentation \(\.pptx\)/).first()).toBeVisible({
    timeout: 30_000,
  });
});
