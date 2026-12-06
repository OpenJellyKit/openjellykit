import { expect, openTool, test, watchPage } from '@e2e/support';

test('fills a common viewport and converts', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/viewport-unit-calculator');
  await expect(page.getByText('50vw is 720px in a 1440px × 900px viewport.')).toBeVisible();
  await page.getByRole('button', { name: 'Tablet 768 × 1024' }).click();
  await expect(page.getByRole('button', { name: 'Tablet 768 × 1024' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('50vw is 384px in a 768px × 1024px viewport.')).toBeVisible();
  watch.assertClean();
});
