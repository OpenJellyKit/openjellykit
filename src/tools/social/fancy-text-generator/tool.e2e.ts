import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows typed text in every style', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/fancy-text-generator');
  await page.getByRole('textbox', { name: 'Your text' }).fill('Hi 5');
  await expect(page.getByText('\u{1D407}\u{1D422} \u{1D7D3}', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Styles' }).getByRole('listitem')).toHaveCount(27);
  watch.assertClean();
});

test('a style route opens on its group', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/upside-down-text');
  await page.getByRole('textbox', { name: 'Your text' }).fill('hello');
  await expect(page.getByText('ollǝɥ', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Styles' }).getByRole('listitem')).toHaveCount(1);
  watch.assertClean();
});
