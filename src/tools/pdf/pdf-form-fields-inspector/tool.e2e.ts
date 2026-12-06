import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('lists the fields of a form and exports them', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([595, 842]);
  const form = pdf.getForm();
  const name = form.createTextField('applicant.name');
  name.enableRequired();
  name.addToPage(sheet, { x: 50, y: 700, width: 200, height: 20 });
  form.createCheckBox('agree').addToPage(sheet, { x: 50, y: 650, width: 15, height: 15 });

  await openTool(page, 'pdf/pdf-form-fields-inspector');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'application.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText('2 form fields, 1 required.').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('cell', { name: 'applicant.name' })).toBeVisible();
  const json = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download JSON' }).click(),
  );
  const parsed = JSON.parse(json.bytes.toString('utf8')) as { fields: { name: string }[] };
  expect(parsed.fields.map((field) => field.name)).toEqual(['applicant.name', 'agree']);
  watch.assertClean();
});
