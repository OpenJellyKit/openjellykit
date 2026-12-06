import { expect, openTool, test, watchPage } from '@e2e/support';

test('runs, records laps and stops', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/stopwatch');
  const timer = page.getByRole('timer');
  await expect(timer).toHaveText('00:00.00');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(timer).not.toHaveText('00:00.00');
  await page.getByRole('button', { name: 'Lap' }).click();
  await page.getByRole('button', { name: 'Lap' }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  const stopped = await timer.textContent();
  await page.waitForTimeout(200);
  await expect(timer).toHaveText(stopped ?? '');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(timer).toHaveText('00:00.00');
  watch.assertClean();
});
