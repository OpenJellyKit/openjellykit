import { expect, openTool, test, watchPage } from '@e2e/support';

test('formats HTML, then minifies it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-formatter');
  const input = page.getByRole('textbox', { name: 'HTML' });
  const result = page.getByRole('textbox', { name: 'Result' });
  await input.fill('<ul><li>One</li><li>Two</li></ul>');
  await expect(result).toHaveValue('<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>\n');
  await page.getByRole('radio', { name: 'Minify' }).check({ force: true });
  await input.fill('<div>\n  <!-- note -->\n  <p>Hello   <b>big</b>\n  world</p>\n</div>\n');
  await expect(result).toHaveValue('<div><p>Hello <b>big</b> world</p></div>');
  await expect(page.getByText(/38\.5% smaller/)).toBeVisible();
  watch.assertClean();
});

test('the minifier route starts in Minify mode', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-minifier');
  await expect(page.getByRole('radio', { name: 'Minify' })).toBeChecked();
  await page.getByRole('textbox', { name: 'HTML' }).fill('<p>\n  a   b\n</p>');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('<p>a b</p>');
  watch.assertClean();
});
