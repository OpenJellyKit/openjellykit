import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('turns the sample timesheet into an invoice PDF and CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/timesheet-to-invoice');
  await page.getByRole('button', { name: 'Load a sample timesheet' }).click();
  await expect(page.getByText('6 entries on 5 invoice lines')).toBeVisible();
  await expect(page.getByText('1,753.00').first()).toBeVisible();

  const csv = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download CSV' }).click(),
  );
  expect(csv.bytes.toString('utf8')).toContain('Total due (GBP),,,"1,753.00"');

  const pdf = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PDF' }).click(),
  );
  expect(pdf.name).toBe('invoice-INV-2026-014.pdf');
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  watch.assertClean();
});

test('names the line that cannot be read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/timesheet-to-invoice');
  await page
    .getByRole('textbox', { name: 'Time entries, one per line' })
    .fill('2026-11-03, Design, 2\n2026-11-31, Build, 3');
  await expect(
    page.getByText('Line 2: “2026-11-31” is not a date in the chosen format.'),
  ).toBeVisible();
  watch.assertClean();
});
