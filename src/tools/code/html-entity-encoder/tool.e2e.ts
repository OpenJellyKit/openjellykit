import { expect, openTool, test, watchPage } from '@e2e/support';

test('escapes markup, then decodes named entities with the browser’s parser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-entity-encoder');
  const input = page.getByRole('textbox', { name: 'Input' });
  const result = page.getByRole('textbox', { name: 'Result' });

  await input.fill('<a title="x">Café & 😀</a>');
  await expect(result).toHaveValue('&lt;a title=&quot;x&quot;&gt;Café &amp; 😀&lt;/a&gt;');

  await page.getByText('All non-ASCII', { exact: true }).click();
  await expect(result).toHaveValue(
    '&lt;a title=&quot;x&quot;&gt;Caf&#233; &amp; &#128512;&lt;/a&gt;',
  );

  await page.getByText('Decode', { exact: true }).click();
  await input.fill('Caf&eacute; &amp; &notin; &check; &#x1F600; &copy2026 &bogus;');
  await expect(result).toHaveValue('Café & ∉ ✓ 😀 ©2026 &bogus;');
  watch.assertClean();
});
