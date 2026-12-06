import { PDFDict, PDFDocument, type PDFHexString, PDFName } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('adds and nests bookmarks, then saves them', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  pdf.addPage([600, 800]);
  pdf.addPage([600, 800]);

  await openTool(page, 'pdf/pdf-bookmarks-editor');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'guide.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Add bookmark' }).click();
  await page.getByRole('textbox', { name: 'Title of bookmark 1' }).fill('Getting started');
  await page.getByRole('button', { name: 'Add bookmark' }).click();
  await page.getByRole('textbox', { name: 'Title of bookmark 2' }).fill('Installing');
  await page.getByRole('textbox', { name: 'Page of bookmark 2' }).fill('3');
  await page.getByRole('button', { name: 'Nest bookmark 2 under the one above' }).click();
  await page.getByRole('button', { name: 'Make edited copy' }).click();
  const download = page.getByRole('button', { name: 'Download' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await PDFDocument.load((await savedFile(page, () => download.click())).bytes);
  const root = saved.catalog.lookup(PDFName.of('Outlines'), PDFDict);
  const first = root.lookup(PDFName.of('First'), PDFDict);
  expect((first.lookup(PDFName.of('Title')) as PDFHexString).decodeText()).toBe('Getting started');
  const child = first.lookup(PDFName.of('First'), PDFDict);
  expect((child.lookup(PDFName.of('Title')) as PDFHexString).decodeText()).toBe('Installing');
  watch.assertClean();
});
