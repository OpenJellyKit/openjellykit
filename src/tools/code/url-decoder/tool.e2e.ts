import { expect, openTool, test, watchPage } from '@e2e/support';

// A preset of code/url-encoder: what is particular to it is opening in decode mode.
test('opens ready to decode, with + kept until asked', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/url-decoder');
  await expect(page.locator('h1')).toHaveText('URL Decoder');
  await expect(page.getByRole('radio', { name: 'Decode' })).toBeChecked();

  const input = page.getByRole('textbox', { name: 'Input' });
  const result = page.getByRole('textbox', { name: 'Result' });
  await input.fill('%F0%9F%91%8B+caf%C3%A9%zz');
  await expect(result).toHaveValue('👋+café%zz');
  await expect(page.getByText('%zz at character 23 is not a valid encoded sequence')).toBeVisible();

  await page.getByRole('switch', { name: 'Read + as a space' }).click();
  await expect(result).toHaveValue('👋 café%zz');
  watch.assertClean();
});
