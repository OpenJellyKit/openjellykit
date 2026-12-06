import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('previews the example and makes a one-sheet PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/label-sheet-printer');
  await page.getByRole('button', { name: 'Load an example' }).click();
  await expect(
    page.getByRole('img', { name: /^Preview of the first sheet of 1 sheet/ }),
  ).toBeVisible();
  await expect(page.getByText('Springfield, IL 62704')).toBeVisible();

  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(page.getByRole('status').filter({ hasText: '6 labels on 1 sheet.' })).toBeVisible({
    timeout: 30_000,
  });
  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PDF' }).click(),
  );
  expect(pdf.name).toBe('labels.pdf');
  expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(1);
  watch.assertClean();
});

test('names a column the layout asks for that the CSV lacks', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/label-sheet-printer');
  await page.getByRole('textbox', { name: 'Addresses or text' }).fill('Name,City\nAna,Lyon\n');
  await page.getByRole('textbox', { name: 'Label layout' }).fill('{Name}\n{Postcode}');
  await expect(page.getByText(/Postcode/).first()).toBeVisible();
  watch.assertClean();
});
