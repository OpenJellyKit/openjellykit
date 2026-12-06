import { expect, openTool, test, watchPage } from '@e2e/support';

test('renders Markdown safely as you type', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-editor');
  const editor = page.getByRole('textbox', { name: 'Markdown source' });
  await editor.fill(
    '# Hello\n\n- [x] done\n\n<details open ontoggle="window.__hit = 1"><summary>s</summary>x</details><script>window.__hit = 2</script>',
  );
  await expect(page.getByRole('heading', { name: 'Hello' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Done' })).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __hit?: number }).__hit),
  ).toBeUndefined();
  watch.assertClean();
});

test('the toolbar wraps the selection in bold', async ({ page }) => {
  await openTool(page, 'text/markdown-editor');
  const editor = page.getByRole('textbox', { name: 'Markdown source' });
  await editor.fill('make this loud');
  await editor.evaluate((area: HTMLTextAreaElement) => area.setSelectionRange(10, 14));
  await page.getByRole('button', { name: 'Bold (Ctrl+B)' }).click();
  await expect(editor).toHaveValue('make this **loud**');
});

test('the preview route opens on the preview alone', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-preview');
  await expect(page.getByRole('radio', { name: 'Preview' })).toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByRole('heading', { name: 'Trip planning' })).toBeVisible();
  watch.assertClean();
});
