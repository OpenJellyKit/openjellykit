import { expect, test } from '@playwright/test';

test('business/cash-flow-forecast computes presets, updates horizon, and adds cash lines', async ({
  page,
}) => {
  await page.goto('/business/cash-flow-forecast/');

  // Default SaaS preset renders chart & 12-month ledger
  await expect(page.getByRole('img', { name: /cash flow balance/i })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Month 12' })).toBeVisible();

  // Switch scenario preset to Client studio
  await page.getByRole('button', { name: 'Client studio' }).click();
  await expect(page.getByText('Cash-flow positive')).toBeVisible();

  // Switch horizon to 6 months
  await page.getByText('6 mo', { exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Month 6' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Month 12' })).toHaveCount(0);

  // Add a custom inflow line
  await page.getByRole('button', { name: 'Add inflow' }).click();
  await expect(page.locator('input[value="New revenue stream"]')).toBeVisible();
});
