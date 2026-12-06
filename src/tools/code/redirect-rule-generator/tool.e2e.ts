import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes Apache rules, then Netlify lines', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/redirect-rule-generator');
  const input = page.getByRole('textbox', { name: 'Old and new URLs' });
  await input.fill('/about-us /about');
  const result = page.getByRole('textbox', { name: 'Rules' });
  await expect(result).toHaveValue(
    'RewriteEngine On\n\nRewriteRule ^about-us/?$ /about [R=301,L,NE]\n',
  );
  await page.getByRole('combobox', { name: 'Server' }).selectOption('netlify');
  await expect(result).toHaveValue('/about-us  /about  301\n');
  await input.fill('/a /a');
  await expect(page.getByText('Line 1 redirects a URL to itself')).toBeVisible();
  watch.assertClean();
});
