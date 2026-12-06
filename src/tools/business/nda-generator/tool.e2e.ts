import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('fills the agreement and downloads it as PDF and Word', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/nda-generator');
  await page.getByRole('textbox', { name: 'First party', exact: true }).fill('Northwind Ltd');
  await page.getByRole('textbox', { name: 'Second party', exact: true }).fill('Contoso LLC');
  const preview = page.getByRole('article', { name: 'Agreement preview' });
  await expect(preview).toContainText('between Northwind Ltd and Contoso LLC');

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PDF' }).click(),
  );
  expect(pdf.name).toBe('mutual-nda.pdf');
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

  const word = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download Word (.docx)' }).click(),
  );
  expect(word.name).toBe('mutual-nda.docx');
  expect(word.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  watch.assertClean();
});

test('says when the PDF cannot hold a script', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/nda-generator');
  await page.getByRole('textbox', { name: 'Second party', exact: true }).fill('株式会社');
  await expect(page.getByText('The PDF can only use Western European letters')).toBeVisible();
  watch.assertClean();
});
