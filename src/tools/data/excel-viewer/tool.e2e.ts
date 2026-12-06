import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows each sheet of the sample in its own tab', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/excel-viewer');
  await page.getByRole('button', { name: 'Load a sample workbook' }).click();
  const budget = page.getByRole('tab', { name: 'Budget' });
  await expect(budget).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('“Budget”: 5 rows by 6 columns.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Groceries' })).toBeVisible();
  await budget.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('cell', { name: 'Rent includes the parking space.' })).toBeVisible();
  watch.assertClean();
});

test('opens a workbook dropped on it, and refuses a file that is not one', async ({ page }) => {
  await openTool(page, 'data/excel-viewer');
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Ville'], ['Zürich']]), 'Villes');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'villes.ods',
    mimeType: 'application/vnd.oasis.opendocument.spreadsheet',
    buffer: Buffer.from(XLSX.write(book, { type: 'buffer', bookType: 'ods' }) as Uint8Array),
  });
  await expect(page.getByRole('tab', { name: 'Villes' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Zürich' })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('plain text'),
  });
  await expect(page.getByText('This is not an Excel or OpenDocument spreadsheet.')).toBeVisible();
});
