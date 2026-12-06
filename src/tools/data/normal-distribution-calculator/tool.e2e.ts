import { expect, openTool, test, watchPage } from '@e2e/support';

test('finds a probability and a percentile, with the curve', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/normal-distribution-calculator');
  await expect(page.getByText('P(X ≤ 115) = 0.841345, which is 84.1345%.').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /A bell curve centred on 100/ })).toBeVisible();

  await page.getByLabel('Find').selectOption('value');
  await expect(
    page.getByText('95% of the distribution lies below 124.672804.').first(),
  ).toBeVisible();

  await page.getByLabel('Find').selectOption('between');
  await expect(
    page.getByText('P(85 ≤ X ≤ 115) = 0.682689, which is 68.2689%.').first(),
  ).toBeVisible();
  watch.assertClean();
});
