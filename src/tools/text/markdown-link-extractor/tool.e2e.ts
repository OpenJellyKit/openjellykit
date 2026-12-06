import { expect, openTool, test, watchPage } from '@e2e/support';

test('lists links, images and resolved references', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-link-extractor');
  await page
    .getByRole('textbox', { name: 'Markdown' })
    .fill('[Docs][d] and ![Logo](logo.png)\n\n[d]: https://docs.example.com\n');
  await expect(page.getByText('Found 1 link and 1 image.').first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'https://docs.example.com' }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Reference link' })).toBeVisible();
  watch.assertClean();
});
