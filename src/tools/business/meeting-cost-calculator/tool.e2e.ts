import { expect, openTool, test, watchPage } from '@e2e/support';

test('prices the meeting and runs the live meter', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/meeting-cost-calculator');
  await expect(page.getByText('230.77').first()).toBeVisible();

  const meter = page.getByRole('region', { name: 'Live meter' });
  await meter.getByRole('button', { name: 'Start' }).click();
  const timers = meter.getByRole('timer');
  await expect(timers.first()).not.toHaveText('0:00:00', { timeout: 5000 });
  await meter.getByRole('button', { name: 'Pause' }).click();
  await expect(meter.getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(timers.nth(1)).not.toHaveText('0.00');

  await meter.getByRole('button', { name: 'Reset' }).click();
  await expect(timers.first()).toHaveText('0:00:00');
  watch.assertClean();
});
