import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens the entity tool ready to decode, under its own title', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/html-entity-decoder');
  await expect(page.locator('h1')).toHaveText('HTML Entity Decoder');
  await expect(page.getByRole('radio', { name: 'Decode' })).toBeChecked();

  await page
    .getByRole('textbox', { name: 'Input' })
    .fill('Fish &amp; chips &ndash; &#150; &lt;b&gt;');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('Fish & chips – – <b>');

  await page.getByRole('switch', { name: 'Keep markup escapes' }).click();
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    'Fish &amp; chips – – &lt;b&gt;',
  );
  watch.assertClean();
});
