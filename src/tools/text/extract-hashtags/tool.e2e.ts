import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens on hashtags, counted, with its own example', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/extract-hashtags');
  await expect(page.getByRole('combobox', { name: 'Find' })).toHaveValue('hashtags');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByRole('textbox', { name: 'Hashtags' })).toHaveValue(
    /^#sunset\t2\n#Travel\t2\n#photography\t2\n/,
  );
  await expect(page.getByText('10 hashtags found, 7 different.')).toBeVisible();
  await page.getByRole('group', { name: 'Order' }).getByText('A to Z', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Hashtags' })).toHaveValue(/^#foodie\t1\n/);
  watch.assertClean();
});
