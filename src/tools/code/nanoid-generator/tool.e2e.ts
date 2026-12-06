import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows a 21-character URL-safe ID with its collision odds', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/nanoid-generator');
  const id = page.getByRole('main').locator('output').first();
  await expect(id).toHaveText(/^[A-Za-z0-9_-]{21}$/);
  await expect(page.getByText('126 bits').first()).toBeVisible();
  await expect(page.getByText('about 1.3 × 10^18').first()).toBeVisible();
  watch.assertClean();
});
