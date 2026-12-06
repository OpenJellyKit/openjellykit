import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports this browser, including what it reads from the user agent', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/browser-info');
  await expect(page.getByText('Window content area', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Operating system', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('H.264 video (MP4)', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('Window content area', { exact: true }).first()).toBeVisible();
  watch.assertClean();
});
