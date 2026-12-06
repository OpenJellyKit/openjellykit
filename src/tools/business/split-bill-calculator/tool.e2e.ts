import { expect, openTool, test, watchPage } from '@e2e/support';

test('splits by item, with names, and reports a bad line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/split-bill-calculator');
  await expect(page.getByText('Each person pays 34.50.')).toBeVisible();

  await page.getByText('By item', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'By item' })).toBeChecked();
  await expect(page.getByText('97.18 split between 3 people.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Priya' })).toBeVisible();

  const items = page.getByRole('textbox', { name: 'What each person had' });
  await items.fill('Sam 12');
  await expect(page.getByText('Line 1 needs a name, then a colon')).toBeVisible();

  await items.fill('Zoë: 30\nAlex: 10');
  await expect(page.getByText('46.00 split between 2 people.')).toBeVisible();
  watch.assertClean();
});
