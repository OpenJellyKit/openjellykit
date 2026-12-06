import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts Eastern Time to UTC for summer and winter dates', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/est-to-utc');
  await expect(page.getByRole('combobox', { name: 'To time zone' })).toHaveValue('UTC');
  // The starting date is fixed (1 July 2026): EDT, four hours behind UTC.
  await expect(page.getByText('09:00 in New York is 13:00 in UTC.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Date' }).fill('2026-01-15');
  await expect(page.getByText('09:00 in New York is 14:00 in UTC.')).toBeVisible();
  watch.assertClean();
});
