import { expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('counts several PDFs and reports the one it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-page-counter');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'three.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
    { name: 'two.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
    { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') },
  ]);
  await expect(page.getByText('5 pages in 2 PDFs; 1 could not be read')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('This file could not be read as a PDF.')).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download CSV' }).click(),
  );
  const rows = saved.bytes.toString('utf8').split('\r\n');
  expect(rows[0]).toBe('File,Pages,Page sizes,Encrypted,Error');
  expect(rows.slice(1, 4).map((row) => row.split(',')[0])).toEqual([
    'three.pdf',
    'two.pdf',
    'broken.pdf',
  ]);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('No PDFs yet')).toBeVisible();
  watch.assertClean();
});
