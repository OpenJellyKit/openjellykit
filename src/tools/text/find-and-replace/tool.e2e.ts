import { expect, openTool, test, watchPage } from '@e2e/support';

test('replaces with a regular expression in the worker and counts matches', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/find-and-replace');
  await page.getByRole('textbox', { name: 'Text' }).fill('2026-04-15 and 2025-12-01');
  await page.getByLabel('Regular expression').check();
  await page.getByRole('textbox', { name: 'Find' }).fill('(\\d{4})-(\\d{2})-(\\d{2})');
  await page.getByRole('textbox', { name: 'Replace with' }).fill('$3/$2/$1');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '15/04/2026 and 01/12/2025',
  );
  await expect(page.getByText('Replaced 2 matches.')).toBeVisible();
  watch.assertClean();
});
