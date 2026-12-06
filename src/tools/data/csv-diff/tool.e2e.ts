import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('compares the sample tables by id and offers the report', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/csv-diff');
  await page.getByRole('button', { name: 'Load sample tables' }).click();
  await expect(page.getByText('4 differences found.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'avery@example.org' })).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download report' }).click(),
  );
  expect(saved.name).toBe('csv-differences.csv');
  expect(saved.bytes.toString('utf8')).toContain('Removed,3,,3 | Lars Berg');
  watch.assertClean();
});
