import { expect, openTool, test, watchPage } from '@e2e/support';

test('splits on the pattern and tidies the pieces', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/regex-splitter');
  await page.getByRole('textbox', { name: 'Text' }).fill('flour, sugar ;butter,, eggs');
  await expect(page.getByRole('textbox', { name: 'Pieces' })).toHaveValue(
    'flour\nsugar\nbutter\neggs',
  );
  watch.assertClean();
});
