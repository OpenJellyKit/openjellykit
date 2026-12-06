import { expect, openTool, test, watchPage } from '@e2e/support';

test('previews the README as it is written', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/readme-generator');
  await page.getByRole('textbox', { name: 'Project name' }).fill('orbit-db-tools');
  const preview = page.getByRole('region', { name: 'Preview of the README' });
  await expect(preview.getByRole('heading', { level: 2, name: 'orbit-db-tools' })).toBeVisible();
  await expect(preview.getByRole('heading', { level: 3, name: 'Installation' })).toBeVisible();
  await expect(preview.locator('img')).toHaveCount(0);
  watch.assertClean();
});
