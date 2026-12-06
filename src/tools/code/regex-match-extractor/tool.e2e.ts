import { expect, openTool, test, watchPage } from '@e2e/support';

test('extracts matches in a worker and reports a bad pattern', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/regex-match-extractor');
  await page
    .getByRole('textbox', { name: 'Text' })
    .fill('Mail ana@example.com, then bo@mail.example.org and ana@example.com.');
  const result = page.getByRole('textbox', { name: 'Extracted' });
  await expect(result).toHaveValue('ana@example.com\nbo@mail.example.org\nana@example.com');

  await page.getByRole('switch', { name: 'Remove duplicates' }).click();
  await expect(result).toHaveValue('ana@example.com\nbo@mail.example.org');

  await page.getByRole('textbox', { name: 'Pattern' }).fill('([a-z');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That pattern is not a valid regular expression.',
  );
  watch.assertClean();
});
