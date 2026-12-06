import { expect, openTool, test, watchPage } from '@e2e/support';

// A preset of calc/shape-area-volume: it opens on a circle, solved from its radius.
test('opens on a circle and solves it from an area', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/circle-calculator');
  await expect(page.getByRole('combobox', { name: 'Shape', exact: true })).toHaveValue('circle');
  await expect(page.getByText('A = πr² = π × 3² = 28.274 cm²')).toBeVisible();

  await page.getByRole('combobox', { name: 'Known measure' }).selectOption('area');
  const area = page.getByRole('textbox', { name: 'Area', exact: true });
  await area.fill('100');
  await expect(page.getByText('r = √(A ÷ π) = √(100 ÷ π) = 5.642 cm')).toBeVisible();
  await expect(page.getByText('C = 2√(πA) = 2 × √(π × 100) = 35.449 cm')).toBeVisible();

  await area.fill('0');
  await expect(page.getByText('Area must be a number greater than zero.')).toBeVisible();
  watch.assertClean();
});
