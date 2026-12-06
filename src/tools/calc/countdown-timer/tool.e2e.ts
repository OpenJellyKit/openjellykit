import { expect, openTool, test, watchPage } from '@e2e/support';

test('counts a short timer down to zero and says so', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/countdown-timer');
  await page.getByRole('textbox', { name: 'Minutes' }).fill('0');
  await page.getByRole('textbox', { name: 'Seconds' }).fill('2');
  await expect(page.getByRole('timer')).toHaveText('00:02');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Time is up.' })).toBeVisible({
    timeout: 6000,
  });
  await expect(page.getByRole('timer')).toHaveText('00:00');
  watch.assertClean();
});
