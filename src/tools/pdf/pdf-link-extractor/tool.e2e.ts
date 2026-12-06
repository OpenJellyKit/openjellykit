import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('lists the sample’s links and downloads them as CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-link-extractor');
  await page.getByRole('button', { name: 'Try a sample PDF' }).click();
  await expect(page.getByText('6 links to 6 addresses.')).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole('cell', { name: 'https://dashboard.company.example/survey' }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'mailto:team@company.example' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Page 2', exact: true })).toBeVisible();

  const csv = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download CSV' }).click(),
  );
  expect(csv.name).toBe('sample-project-report-links.csv');
  const lines = csv.bytes.toString('utf8').trim().split('\r\n');
  expect(lines[0]).toBe('Page,Type,Address,Found as');
  expect(lines).toHaveLength(7);
  expect(lines).toContain('2,Web,https://data.company.example/survey.csv,Text only');

  // Switching off text addresses needs no second read.
  await page.getByRole('switch', { name: /Addresses written in the text/ }).click();
  await expect(page.getByText('2 links to 2 addresses.')).toBeVisible();
  watch.assertClean();
});
