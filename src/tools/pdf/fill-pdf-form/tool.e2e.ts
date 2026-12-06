import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('fills a form and saves a copy with the answers', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([595, 842]);
  const form = pdf.getForm();
  form.createTextField('name').addToPage(sheet, { x: 50, y: 700, width: 200, height: 20 });
  form.createCheckBox('agree').addToPage(sheet, { x: 50, y: 650, width: 15, height: 15 });
  const size = form.createDropdown('size');
  size.addOptions(['Small', 'Large']);
  size.addToPage(sheet, { x: 50, y: 600, width: 120, height: 20 });

  await openTool(page, 'pdf/fill-pdf-form');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'order.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('textbox', { name: 'name' }).fill('Ada Lovelace');
  await page.getByRole('switch', { name: 'agree' }).check();
  await page.getByRole('combobox', { name: 'size' }).selectOption('Large');
  await page.getByRole('button', { name: 'Make filled copy' }).click();
  const download = page.getByRole('button', { name: 'Download' });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  const filled = (await PDFDocument.load(saved.bytes)).getForm();
  expect(filled.getTextField('name').getText()).toBe('Ada Lovelace');
  expect(filled.getCheckBox('agree').isChecked()).toBe(true);
  expect(filled.getDropdown('size').getSelected()).toEqual(['Large']);
  watch.assertClean();
});
