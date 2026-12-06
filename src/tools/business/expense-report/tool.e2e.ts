import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('adds a receipt, totals the sample and builds the PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/expense-report');
  await page.getByRole('button', { name: 'Load sample expenses' }).click();
  await expect(page.getByText('4 expenses with 0 receipts attached')).toBeVisible();
  await expect(page.getByText('476.70').first()).toBeVisible();

  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'parking.png', mimeType: 'image/png', buffer: makePng(320, 480) });
  await page.getByRole('group', { name: 'Expense 5' }).getByLabel('Date').fill('2026-11-05');
  await page.getByRole('group', { name: 'Expense 5' }).getByLabel('Amount').fill('12.00');
  await expect(page.getByText('5 expenses with 1 receipt attached')).toBeVisible();
  await expect(page.getByText('488.70').first()).toBeVisible();

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PDF with receipts' }).click(),
  );
  expect(pdf.name).toBe('expense-report-2026-11-03.pdf');
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  watch.assertClean();
});

test('says which expense needs a date', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/expense-report');
  await page.getByRole('group', { name: 'Expense 1' }).getByLabel('Amount').fill('5');
  await expect(page.getByText('Expense 1: enter the date.')).toBeVisible();
  watch.assertClean();
});
