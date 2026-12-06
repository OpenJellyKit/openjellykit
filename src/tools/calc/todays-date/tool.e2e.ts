import { expect, openTool, test, watchPage } from '@e2e/support';

// A fixed zone and a fake clock make the test the same on any machine at any hour.
test.use({ timezoneId: 'Pacific/Auckland' });

test('shows the device’s date and turns over at midnight', async ({ page }) => {
  const watch = watchPage(page);
  await page.clock.install({ time: new Date('2026-12-31T23:00:00+13:00') });
  await openTool(page, 'calc/todays-date');
  const formats = page.getByRole('region', { name: 'Today' });
  await expect(formats.getByText('2026-12-31', { exact: true })).toBeVisible();
  await expect(formats.getByText('12/31/2026', { exact: true })).toBeVisible();
  await expect(formats.getByText('31/12/2026', { exact: true })).toBeVisible();
  await expect(formats.getByText(/Pacific\/Auckland/)).toBeVisible();

  await page.clock.fastForward('01:00:00');
  await expect(formats.getByText('2027-01-01', { exact: true })).toBeVisible();
  await expect(formats.getByText('Friday, January 1, 2027').first()).toBeVisible();
  watch.assertClean();
});
