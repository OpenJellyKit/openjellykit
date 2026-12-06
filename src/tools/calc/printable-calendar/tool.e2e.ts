import { expect, openTool, test, watchPage } from '@e2e/support';

test('draws a month with events and prints only the calendar', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/printable-calendar');

  await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2026');
  await page.getByRole('combobox', { name: 'Month' }).selectOption('3');
  const preview = page.getByRole('region', { name: 'Preview' });
  const sheet = preview.getByRole('article', { name: 'March 2026' });
  await expect(sheet).toBeVisible();

  await page
    .getByRole('textbox', { name: 'Events, one per line' })
    .fill('2026-03-14 Dentist\n03-20 Equinox');
  await expect(sheet.getByRole('cell', { name: '14 Dentist' })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: '2 events on this calendar.' }),
  ).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.pc-print-root')).toBeVisible();
  await expect(page.locator('header').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.pc-print-root')).toBeHidden();

  await page.getByRole('radio', { name: 'Whole year' }).check({ force: true });
  await expect(preview.getByRole('article', { name: '2026' })).toBeVisible();
  await expect(preview.getByRole('list', { name: 'Events this year' })).toContainText('Dentist');

  watch.assertClean();
});

test('a line without a date is reported with its number', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/printable-calendar');
  await page.getByRole('textbox', { name: 'Events, one per line' }).fill('Dentist on Tuesday');
  await expect(page.getByRole('region', { name: 'Preview' }).getByRole('alert')).toContainText(
    'Line 1: “Dentist on Tuesday” does not start with a date.',
  );
  watch.assertClean();
});
