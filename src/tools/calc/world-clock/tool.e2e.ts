import { expect, openTool, test, watchPage } from '@e2e/support';

test('adds and removes a city, keeping the board in the address', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/world-clock');
  await expect(page.getByRole('heading', { name: 'Tokyo' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Time zone' }).selectOption('Europe/Paris');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paris' })).toBeVisible();
  await expect(page).toHaveURL(/Paris/);
  await page.getByRole('button', { name: 'Remove Tokyo' }).click();
  await expect(page.getByRole('heading', { name: 'Tokyo' })).toHaveCount(0);
  watch.assertClean();
});
