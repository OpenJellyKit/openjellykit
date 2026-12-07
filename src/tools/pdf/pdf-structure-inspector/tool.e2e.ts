import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, makePdf, openTool, test, watchPage } from '@e2e/support';

test('reports the structure of a dropped PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-structure-inspector');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) });
  await expect(page.getByText('PDF 1.7, 3 pages.').first()).toBeVisible();
  await expect(page.getByText('Tagged for accessibility').first()).toBeVisible();
  watch.assertClean();
});

test('writes the other reports on the same file without asking for it again', async ({ page }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  doc.addPage().drawText('Hello', { font });
  doc.addPage();
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-structure-inspector');
  const view = page.getByRole('combobox', { name: 'Report on' });
  await expect(view).toHaveValue('structure');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await expect(page.getByText('PDF 1.7, 2 pages.').first()).toBeVisible();

  await view.selectOption('fonts');
  await expect(
    page.getByText('1 font, all embedded or built into every reader.').first(),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Times-Roman' })).toBeVisible();

  await view.selectOption('version');
  await expect(page.getByText('This file is PDF 1.7.').first()).toBeVisible();
  await expect(page.getByText('Not encrypted')).toBeVisible();

  await view.selectOption('colors');
  await expect(page.getByText('0 images; no color spaces found.').first()).toBeVisible();

  await view.selectOption('structure');
  await expect(page.getByText('PDF 1.7, 2 pages.').first()).toBeVisible();
  // The file is still the one that was dropped: nothing asked for it a second time.
  await expect(page.getByText('doc.pdf').first()).toBeVisible();
  watch.assertClean();
});
