import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts a pasted command and reports what it left out', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/curl-converter');
  await page
    .getByRole('textbox', { name: 'curl command' })
    .fill(`curl -s -x proxy:8080 -H 'X-Note: it'\\''s' -d 'a=1' https://api.example.com/items`);
  const result = page.getByRole('textbox', { name: 'Code' });
  await expect(result).toHaveValue(/await fetch\('https:\/\/api\.example\.com\/items', \{/);
  await expect(result).toHaveValue(/'X-Note': 'it\\'s',/);
  await expect(page.getByText('-x was left out', { exact: false })).toBeVisible();

  await page.getByRole('combobox', { name: 'Convert to' }).selectOption('python');
  await expect(result).toHaveValue(/response = requests\.post\(/);
  watch.assertClean();
});

test('explains a command it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/curl-converter');
  await page.getByRole('textbox', { name: 'curl command' }).fill(`curl 'https://x.test`);
  await expect(page.getByRole('alert').filter({ hasText: 'never closed' })).toBeVisible();
  watch.assertClean();
});
