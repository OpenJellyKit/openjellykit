import { expect, makePdf, openTool, pdfPageWidths, savedFile, test, watchPage } from '@e2e/support';

test('adds a left margin in points', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/add-pdf-margins');
  await page.getByRole('group', { name: 'Unit' }).getByText('pt', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'pt' })).toBeChecked();
  for (const side of ['Top', 'Right', 'Bottom'])
    await page.getByLabel(side, { exact: true }).fill('0');
  await page.getByLabel('Left', { exact: true }).fill('36');
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'scan.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
    ]);
  await expect(page.getByText('2 pages')).toBeVisible();
  await page.getByRole('button', { name: 'Add margins' }).click();
  const files = page.getByRole('region', { name: 'Files (1)' });
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 file done');
  const saved = await savedFile(page, () =>
    files.getByRole('button', { name: 'Save scan-margins.pdf', exact: true }).click(),
  );
  expect(await pdfPageWidths(saved.bytes)).toEqual([136, 146]);
  watch.assertClean();
});
