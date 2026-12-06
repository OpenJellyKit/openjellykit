import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { writeParquet } from './writer';

test('opens the sample, pages through its rows and saves them as CSV', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/parquet-viewer');
  await page.getByRole('button', { name: 'Load a sample file' }).click();
  await expect(page.getByText('120 rows in 8 columns and 2 row groups.')).toBeVisible();
  await expect(page.getByText('Rows 1 to 25 of 120')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /rainfall_mm/ })).toBeVisible();

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Rows 26 to 50 of 120')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: '26', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Save as CSV' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'weather-readings.csv' }).click(),
  );
  const lines = saved.bytes.toString('utf8').split('\n');
  expect(lines[0]).toBe(
    'reading_id,station,observed_at,local_date,temperature_c,rainfall_mm,wind_gust,alerts',
  );
  expect(lines[1]).toMatch(/^1,Harbour Point,2024-03-01T00:00:00\.000000Z,2024-03-01,/);
  expect(lines).toHaveLength(122);
  watch.assertClean();
});

test('names the codec that keeps rows from being read, and still shows the schema', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'data/parquet-viewer');
  const bytes = writeParquet({
    columns: [{ name: 'amount', physical: 'INT64', repetition: 'REQUIRED' }],
    rows: [{ amount: 5n }],
    codecs: { amount: 'ZSTD' },
    compress: { ZSTD: (input) => input },
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'packed.parquet',
    mimeType: 'application/vnd.apache.parquet',
    buffer: Buffer.from(bytes),
  });
  await expect(page.getByText(/every column is compressed with ZSTD/)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'amount', exact: true }).first()).toBeVisible();
  watch.assertClean();
});

test('refuses a file that is not Parquet, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/parquet-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'table.parquet',
    mimeType: 'application/vnd.apache.parquet',
    buffer: Buffer.from('id,name\n1,Ada\n'),
  });
  await expect(page.getByText(/This file is not a Parquet file/)).toBeVisible();
  watch.assertClean();
});
