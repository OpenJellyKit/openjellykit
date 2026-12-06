import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/*
 * This route is a preset of data/csv-json-converter: the same tool, opened
 * with the direction set to JSON to CSV.
 */

const RECORDS = '[{"name":"Okafor, Avery","city":"Lisbon"},{"name":"Mei","visits":3}]';

test('converts JSON to CSV without touching the options', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/json-to-csv');
  await expect(page.locator('h1')).toHaveText('JSON to CSV Converter');
  await expect(page.getByRole('radio', { name: 'JSON to CSV' })).toBeChecked();

  await page.getByRole('textbox', { name: 'Input' }).fill(RECORDS);
  // Every key becomes a column, and the name with a comma in it is quoted.
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'name,city,visits\n"Okafor, Avery",Lisbon,\nMei,,3',
  );
  await expect(page.getByText('2 rows and 3 columns written.')).toBeVisible();

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save data.csv' }).click(),
  );
  expect(saved.name).toBe('data.csv');
  expect(saved.bytes.toString()).toContain('"Okafor, Avery",Lisbon,');
  watch.assertClean();
});

test('opens a .json file, as its meta.ts declares, and can still go the other way', async ({
  page,
}) => {
  await openTool(page, 'data/json-to-csv');
  // The file types offered come from this route's own `accepts`, not its host's.
  const picker = page.locator('input[type="file"]');
  await expect(picker).toHaveAttribute('accept', 'application/json,text/json,.json');
  await picker.setInputFiles({
    name: 'people.json',
    mimeType: 'application/json',
    buffer: Buffer.from(RECORDS),
  });
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(/^name,city,visits/);

  // The swap button feeds the CSV back in and flips the direction, as on the host.
  await page.getByRole('button', { name: 'Use output as input and reverse' }).click();
  await expect(page.getByRole('radio', { name: 'CSV to JSON' })).toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(/"city": "Lisbon"/);
});
